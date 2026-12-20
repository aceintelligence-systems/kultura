"""
Kultura 5-Point Model Health Probe.

Each model receives a concrete, user-facing checklist instead of a cryptic
"1/5" badge:

  1. process_alive        - engine health endpoint / Docker container is alive
  2. model_ready          - formal model state is READY/IDLE (not loading)
  3. vram_within_budget   - model fits/spends within the GPU VRAM budget
  4. chat_template_resolves - model has a usable chat template (not raw base)
  5. smoke_test_5_tokens  - a bounded 5-token generation returns a token

Exposed via /api/model-health and /api/providers/{provider}/models/{model}/health.
"""

from __future__ import annotations

import asyncio
import json
import logging
import time
from typing import Any, Dict, List, Optional

from core.model_capabilities import resolve_model_capabilities
from services.docker_manager import docker_manager
from services.model_state import RESIDENT_STATES, model_state_tracker
from services.providers import get_provider

logger = logging.getLogger("kultura.model_health")


def _check(
    check_id: str,
    label: str,
    passed: bool,
    detail: str,
    *,
    skipped: bool = False,
) -> Dict[str, Any]:
    return {
        "id": check_id,
        "label": label,
        "passed": bool(passed),
        "skipped": bool(skipped),
        "detail": detail,
    }


def _model_caps(matched: Any, provider_name: str, model_name: str):
    return resolve_model_capabilities(
        model_id=model_name,
        provider=provider_name,
        parameter_size=getattr(matched, "parameter_size", None) if matched else None,
        architecture=getattr(matched, "architecture", None) if matched else None,
        context_length=getattr(matched, "context_length", None) if matched else None,
        active_context_length=getattr(matched, "active_context_length", None) if matched else None,
        supports_vision=getattr(matched, "supports_vision", None) if matched else None,
        has_chat_template=getattr(matched, "has_chat_template", None) if matched else None,
        is_base_model=getattr(matched, "is_base_model", None) if matched else None,
    )


def _build_smoke_payload(provider_name: str, model_name: str) -> Dict[str, Any]:
    payload: Dict[str, Any] = {
        "model": model_name,
        "messages": [{"role": "user", "content": "Reply with OK."}],
        "stream": True,
        "temperature": 0.0,
        "max_tokens": 5,
        "options": {"num_predict": 5, "num_ctx": 512, "temperature": 0.0},
    }
    if provider_name in ("llamacpp", "koboldcpp"):
        payload["chat_template_kwargs"] = {"enable_thinking": False}
        payload["reasoning_budget"] = 0
    elif provider_name == "ollama":
        payload["think"] = False
        payload["options"]["think"] = False
    return payload


def _extract_smoke_text(raw_chunk: str) -> str:
    """Extract generated text from an SSE chunk emitted by any provider adapter."""
    text_parts: List[str] = []
    for line in str(raw_chunk).splitlines():
        line = line.strip()
        if not line or not line.startswith("data:"):
            continue
        data = line[5:].strip()
        if not data or data == "[DONE]":
            continue
        try:
            parsed = json.loads(data)
        except Exception:
            continue
        choices = parsed.get("choices") or []
        if choices and isinstance(choices, list):
            delta = choices[0].get("delta") or choices[0].get("message") or {}
            content = delta.get("content")
            if isinstance(content, str):
                text_parts.append(content)
            reasoning = delta.get("reasoning_content") or delta.get("thinking") or delta.get("reasoning")
            if isinstance(reasoning, str):
                text_parts.append(reasoning)
            if delta.get("tool_calls"):
                text_parts.append(json.dumps(delta["tool_calls"]))
        message = parsed.get("message") or {}
        if isinstance(message, dict):
            for key in ("content", "thinking"):
                val = message.get(key)
                if isinstance(val, str):
                    text_parts.append(val)
    return "".join(text_parts)


async def _smoke_test(
    provider_name: str,
    provider: Any,
    model_name: str,
    timeout_s: float = 8.0,
) -> Dict[str, Any]:
    started = time.perf_counter()
    payload = _build_smoke_payload(provider_name, model_name)
    stream = None
    try:
        stream = provider.chat_completion_stream(payload)
        collected = ""
        async def _consume() -> str:
            nonlocal collected
            async for chunk in stream:
                collected += _extract_smoke_text(chunk)
                if len(collected.strip()) >= 1:
                    break
            return collected

        collected = await asyncio.wait_for(_consume(), timeout=timeout_s)
    except asyncio.TimeoutError:
        return _check(
            "smoke_test_5_tokens",
            "5-token smoke test returns",
            False,
            f"Timed out after {timeout_s:.1f}s waiting for first token",
        )
    except Exception as exc:
        return _check(
            "smoke_test_5_tokens",
            "5-token smoke test returns",
            False,
            f"Smoke test failed: {str(exc)[:180]}",
        )
    finally:
        if stream is not None and hasattr(stream, "aclose"):
            try:
                await stream.aclose()
            except Exception:
                pass

    elapsed_ms = round((time.perf_counter() - started) * 1000.0, 1)
    text = collected.strip()
    if text:
        return _check(
            "smoke_test_5_tokens",
            "5-token smoke test returns",
            True,
            f"Returned {len(text)} chars within 5-token cap in {elapsed_ms}ms",
        )
    return _check(
        "smoke_test_5_tokens",
        "5-token smoke test returns",
        False,
        f"No token content returned in {elapsed_ms}ms",
    )


async def probe_model_health(
    provider_name: str,
    model_name: Optional[str] = None,
    *,
    run_smoke: bool = True,
    smoke_timeout_s: float = 8.0,
) -> Dict[str, Any]:
    """Run the 5-point health checklist for one provider/model."""
    provider = get_provider(provider_name)
    spec_name = provider_name

    models: List[Any] = []
    try:
        models = await asyncio.wait_for(provider.list_models(), timeout=3.0)
    except Exception:
        models = []

    resolved_model = model_name
    if not resolved_model:
        try:
            from services.orchestrator import orchestrator
            if orchestrator.active_provider == provider_name and orchestrator.active_model:
                resolved_model = orchestrator.active_model
        except Exception:
            pass
    if not resolved_model and models:
        active = next((m for m in models if getattr(m, "is_active", False)), None)
        if active is not None:
            resolved_model = active.name or active.id
        else:
            resolved_model = models[0].name or models[0].id
    resolved_model = resolved_model or ""

    matched = None
    if resolved_model:
        matched = next(
            (
                m for m in models
                if (getattr(m, "name", None) == resolved_model or getattr(m, "id", None) == resolved_model)
            ),
            None,
        )
        if matched is None:
            lowered = resolved_model.lower()
            matched = next(
                (
                    m for m in models
                    if str(getattr(m, "name", "") or "").lower() == lowered
                    or str(getattr(m, "id", "") or "").lower() == lowered
                ),
                None,
            )

    checks: List[Dict[str, Any]] = []

    # 1. Process alive (container/engine reachability)
    health_ok = False
    health_detail = "Unreachable"
    try:
        health_ok = bool(await asyncio.wait_for(provider.check_health(), timeout=2.0))
        health_detail = "Engine health endpoint OK" if health_ok else "Engine health endpoint unreachable"
    except Exception as exc:
        health_ok = False
        health_detail = f"Health probe error: {str(exc)[:140]}"

    container_ok = True
    container_detail = ""
    try:
        is_container = bool(getattr(provider, "is_container", False))
        cname = getattr(provider, "container_name", None)
        if is_container and cname and bool(docker_manager.is_available()):
            cstatus = docker_manager.get_container_status(cname)
            if isinstance(cstatus, dict) and "running" in cstatus and not cstatus.get("running"):
                container_ok = False
                container_detail = f"Container {cname} is not running"
            elif isinstance(cstatus, dict) and cstatus.get("running"):
                container_detail = f"Container {cname} running"
    except Exception:
        pass

    alive = health_ok and container_ok
    checks.append(_check(
        "process_alive",
        "Process / engine alive",
        alive,
        container_detail if (health_ok and container_detail) else (container_detail or health_detail),
    ))

    # 2. Model state READY (not loading)
    engine_info: Optional[Dict[str, Any]] = None
    inspect_model = getattr(provider, "inspect_model", None)
    if resolved_model and callable(inspect_model):
        try:
            engine_info = await asyncio.wait_for(inspect_model(resolved_model), timeout=3.0)
        except Exception as exc:
            engine_info = {
                "available": False,
                "exists": False,
                "resident": False,
                "detail": f"Engine verification error: {str(exc)[:140]}",
            }

    state = model_state_tracker.get_state(spec_name, resolved_model) if resolved_model else None
    if engine_info is not None:
        model_ready = bool(
            engine_info.get("available")
            and engine_info.get("exists")
            and engine_info.get("resident")
        )
        ready_detail = str(engine_info.get("detail") or "Engine model verification failed")
    else:
        model_ready = bool(state in RESIDENT_STATES)
        ready_detail = f"State: {state.value}" if state else "No model state recorded"
        if not model_ready and matched is not None and getattr(matched, "is_active", False):
            try:
                from services.orchestrator import orchestrator
                if orchestrator.active_provider == provider_name and (
                    not resolved_model or orchestrator.active_model == resolved_model
                ):
                    model_ready = True
                    ready_detail = "Model reported active by engine"
            except Exception:
                pass
    if not resolved_model:
        model_ready = False
        ready_detail = "No model selected or discovered"
    checks.append(_check(
        "model_ready",
        "Model state READY (not loading)",
        model_ready,
        ready_detail,
    ))

    # 3. VRAM within budget
    vram_ok = False
    vram_detail = "VRAM telemetry unavailable"
    try:
        from services.orchestrator import orchestrator
        from services.vram_manager import vram_manager
        vram_status = await asyncio.wait_for(orchestrator.get_vram_status(), timeout=2.0)
        total_mb = float(getattr(vram_status, "total_mb", 0.0) or 0.0)
        used_mb = float(getattr(vram_status, "used_mb", 0.0) or 0.0)
        free_mb = float(getattr(vram_status, "free_mb", 0.0) or 0.0)
        loaded = getattr(vram_status, "loaded_models", None) or []
        entry = next(
            (
                e for e in loaded
                if getattr(e, "provider", None) == provider_name
                and getattr(e, "model", None) == resolved_model
            ),
            None,
        )
        if entry is not None:
            entry_mb = float(getattr(entry, "vram_mb", 0.0) or 0.0)
            vram_ok = (total_mb <= 0.0) or (used_mb <= total_mb * 1.05 and entry_mb <= max(total_mb, 1.0))
            vram_detail = (
                f"Resident: {entry_mb:.0f} MB; GPU {used_mb:.0f}/{total_mb:.0f} MB used"
            )
        elif resolved_model:
            try:
                est_mb = await vram_manager.estimate_model_vram_mb(provider, resolved_model)
            except Exception:
                est_mb = 1200.0
            vram_ok = (total_mb <= 0.0) or (free_mb >= min(est_mb, total_mb))
            vram_detail = (
                f"Not loaded; estimated {est_mb:.0f} MB vs {free_mb:.0f} MB free "
                f"of {total_mb:.0f} MB"
            )
        else:
            vram_detail = "No model to budget"
    except Exception as exc:
        vram_detail = f"VRAM probe error: {str(exc)[:140]}"
    checks.append(_check(
        "vram_within_budget",
        "VRAM within budget",
        vram_ok,
        vram_detail,
    ))

    # 4. Chat template resolves
    template_ok = False
    template_detail = "No model to inspect"
    if resolved_model:
        caps = _model_caps(matched, provider_name, resolved_model)
        template_ok = bool(caps.supports_chat)
        if matched is not None and getattr(matched, "has_chat_template", None) is False:
            template_ok = False
        if engine_info is not None and engine_info.get("has_chat_template") is not None:
            template_ok = bool(engine_info["has_chat_template"]) and template_ok
        if template_ok:
            template_detail = f"Chat template resolved (tier: {caps.tier})"
        elif engine_info is not None and engine_info.get("has_chat_template") is False:
            template_detail = "Engine /api/show reports no chat template (raw base model)"
        else:
            template_detail = "Base/completion model has no chat template"
    checks.append(_check(
        "chat_template_resolves",
        "Chat template resolves",
        template_ok,
        template_detail,
    ))

    # 5. 5-token smoke test
    if not run_smoke:
        checks.append(_check(
            "smoke_test_5_tokens",
            "5-token smoke test returns",
            False,
            "Skipped (run_smoke=false)",
            skipped=True,
        ))
    elif not resolved_model:
        checks.append(_check(
            "smoke_test_5_tokens",
            "5-token smoke test returns",
            False,
            "No model selected",
        ))
    elif not alive or not model_ready:
        checks.append(_check(
            "smoke_test_5_tokens",
            "5-token smoke test returns",
            False,
            "Skipped because engine is offline or model is not READY",
        ))
    else:
        checks.append(await _smoke_test(provider_name, provider, resolved_model, timeout_s=smoke_timeout_s))

    applicable = [c for c in checks if not c.get("skipped")]
    passed = sum(1 for c in applicable if c["passed"])
    total = len(applicable)
    return {
        "provider": provider_name,
        "model": resolved_model,
        "healthy": total > 0 and passed == total,
        "score": f"{passed}/{total}",
        "passed": passed,
        "total": total,
        "checks": checks,
        "checked_at": time.time(),
    }


async def check_active_chat_template() -> Dict[str, Any]:
    """Lightweight readiness check: does the active model resolve a chat template?"""
    try:
        from services.orchestrator import orchestrator
        provider_name = orchestrator.active_provider
        model_name = orchestrator.active_model
        if not provider_name or not model_name:
            return {"status": "no_active_model", "resolved": None}
        try:
            provider = get_provider(provider_name)
            models = await asyncio.wait_for(provider.list_models(), timeout=2.0)
        except Exception:
            models = []
        matched = next(
            (
                m for m in models
                if getattr(m, "name", None) == model_name or getattr(m, "id", None) == model_name
            ),
            None,
        )
        caps = _model_caps(matched, provider_name, model_name)
        return {
            "status": "ok" if caps.supports_chat else "base_model",
            "provider": provider_name,
            "model": model_name,
            "resolved": bool(caps.supports_chat),
            "tier": caps.tier,
        }
    except Exception as exc:
        return {"status": "error", "resolved": None, "error": str(exc)[:160]}
