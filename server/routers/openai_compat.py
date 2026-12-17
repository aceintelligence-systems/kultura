"""
OpenAI-Compatible Gateway Router (/v1/models, /v1/chat/completions)
Implements the OpenAI Chat Completions wire contract (streaming SSE chunks +
non-streaming JSON completions, tool_calls, structured response_format,
developer/tool roles, reasoning_effort, and max_completion_tokens) backed by
Kultura's Zero-Waste VRAM Orchestrator, NVML Joule Meter, and RBAC/API-key budgets.
"""

import json
import logging
import time
import uuid
from typing import Any, AsyncGenerator, Dict, List, Optional, Tuple

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import JSONResponse, StreamingResponse

from constants import INTENT_CHAT, INTENT_CODE_AGENT, INTENT_SEARCH_GROUNDED, STATUS_ERROR, STATUS_OK
from core.model_capabilities import resolve_model_capabilities
from database import async_session_factory
from models import RequestTraceModel, UsageLedgerModel, UserModel
from schemas.chat_schemas import ChatCompletionRequest
from services.auth import get_current_user
from services.economics import enforce_api_key_budget
from services.inference_router import preflight_check_provider, translate_inference_error
from services.joule_meter import joule_meter
from services.mcp_service import mcp_service
from services.orchestrator import orchestrator
from services.providers import get_all_providers, get_provider
from services.stream_normalizer import StreamNormalizer, build_provider_payload, estimate_prompt_tokens
from services.tool_loop import MAX_TOOL_ROUNDS, execute_tool_calls_safely, mcp_tools_to_openai_tools

logger = logging.getLogger("kultura.routers.openai_compat")
router = APIRouter(prefix="/v1", tags=["openai-compatible"])


async def resolve_provider_for_request(explicit_provider: Optional[str], model_id: str) -> Tuple[str, Any, Optional[Any]]:
    """
    Resolve target provider adapter for an OpenAI-style request where `provider`
    may be omitted. Prefers the currently active VRAM provider if it owns `model_id`,
    then running/available providers owning `model_id`, falling back to `ollama`.
    """
    if explicit_provider:
        prov = get_provider(explicit_provider)
        matched = None
        try:
            models = await prov.list_models()
            matched = next((m for m in models if m.name == model_id or m.id == model_id), None)
        except Exception:
            pass
        return explicit_provider, prov, matched

    all_provs = get_all_providers()
    ordered_names = list(all_provs.keys())
    if orchestrator.active_provider and orchestrator.active_provider in all_provs:
        ordered_names.remove(orchestrator.active_provider)
        ordered_names.insert(0, orchestrator.active_provider)

    for pname in ordered_names:
        prov = all_provs[pname]
        try:
            models = await prov.list_models()
            matched = next((m for m in models if m.name == model_id or m.id == model_id), None)
            if matched is not None:
                return pname, prov, matched
        except Exception:
            continue

    fallback_name = orchestrator.active_provider or "ollama"
    return fallback_name, get_provider(fallback_name), None


def _resolve_think_params(request: ChatCompletionRequest, model_caps) -> Tuple[str, bool, int, int]:
    """Map reasoning_effort / think_level / enable_thinking / max_completion_tokens."""
    if not model_caps.supports_thinking:
        think_level = "fast"
    elif request.think_level in ("fast", "low", "medium", "high"):
        think_level = request.think_level
    elif request.reasoning_effort in ("none", "minimal", "low", "medium", "high"):
        effort_map = {"none": "fast", "minimal": "low", "low": "low", "medium": "medium", "high": "high"}
        think_level = effort_map[request.reasoning_effort]
    elif not request.enable_thinking or (request.reasoning_budget is not None and request.reasoning_budget == 0):
        think_level = "fast"
    elif request.reasoning_budget is None:
        think_level = model_caps.default_think_level
    elif request.reasoning_budget <= 512:
        think_level = "low"
    elif request.reasoning_budget <= 1024:
        think_level = "medium"
    else:
        think_level = "high"

    effective_thinking = model_caps.supports_thinking and think_level != "fast"
    think_budget = model_caps.think_budgets.get(think_level, 1024) if effective_thinking else 0
    req_max = request.max_completion_tokens or request.max_tokens
    answer_reserve = max(
        model_caps.answer_reserve_tokens,
        int(req_max) if req_max else model_caps.answer_reserve_tokens,
    )
    return think_level, effective_thinking, think_budget, answer_reserve


@router.get("/models")
async def openai_list_models(current_user: UserModel = Depends(get_current_user)):
    """OpenAI-compatible model listing (`GET /v1/models`)."""
    now_ts = int(time.time())
    seen = set()
    data: List[Dict[str, Any]] = []
    for pname, prov in get_all_providers().items():
        try:
            for m in await prov.list_models():
                mid = m.id or m.name
                if not mid or mid in seen:
                    continue
                seen.add(mid)
                data.append({
                    "id": mid,
                    "object": "model",
                    "created": now_ts,
                    "owned_by": f"kultura:{pname}",
                    "provider": pname,
                    "active": bool(m.is_active),
                })
        except Exception:
            continue
    return {"object": "list", "data": data}


@router.get("/models/{model_id:path}")
async def openai_retrieve_model(model_id: str, current_user: UserModel = Depends(get_current_user)):
    """OpenAI-compatible model retrieval (`GET /v1/models/{model}`)."""
    pname, _prov, matched = await resolve_provider_for_request(None, model_id)
    if not matched:
        raise HTTPException(status_code=404, detail=f"Model '{model_id}' not found")
    return {
        "id": matched.id or matched.name,
        "object": "model",
        "created": int(time.time()),
        "owned_by": f"kultura:{pname}",
        "provider": pname,
    }


async def _record_openai_telemetry(
    *,
    user_id: str,
    api_key_id: Optional[str],
    provider_name: str,
    model_name: str,
    final_metrics: Dict[str, Any],
    req_start_time: float,
    req_end_time: float,
    trace_error: Optional[str],
) -> None:
    p_toks = final_metrics["prompt_tokens"]
    c_toks = final_metrics["completion_tokens"]
    t_toks = final_metrics["thinking_tokens"]
    tot_toks = p_toks + c_toks + t_toks
    energy_calc = joule_meter.compute_request_energy(
        start_time=req_start_time,
        end_time=req_end_time,
        prompt_tokens=p_toks,
        completion_tokens=c_toks + t_toks,
    )
    trace_id = f"tr_{uuid.uuid4().hex[:6]}"
    intent = INTENT_CODE_AGENT if "coder" in model_name.lower() else INTENT_CHAT
    status_val = STATUS_ERROR if trace_error else STATUS_OK

    try:
        async with async_session_factory() as persist_db:
            persist_db.add(
                RequestTraceModel(
                    id=str(uuid.uuid4()),
                    trace_id=trace_id,
                    user_id=user_id,
                    api_key_id=api_key_id,
                    provider=provider_name,
                    model=model_name,
                    intent=intent,
                    status=status_val,
                    error_message=trace_error,
                    latency_ms=final_metrics["total_duration_ms"],
                    ttft_ms=final_metrics["ttft_ms"],
                    prompt_tokens=p_toks,
                    completion_tokens=c_toks,
                    thinking_tokens=t_toks,
                    total_tokens=tot_toks,
                    estimated_cost_usd=energy_calc["cost"],
                )
            )
            persist_db.add(
                UsageLedgerModel(
                    id=str(uuid.uuid4()),
                    request_id=trace_id,
                    user_id=user_id,
                    api_key_id=api_key_id,
                    provider=provider_name,
                    model=model_name,
                    prompt_tokens=p_toks,
                    completion_tokens=c_toks + t_toks,
                    total_tokens=tot_toks,
                    duration_ms=final_metrics["total_duration_ms"],
                    energy_j=energy_calc["energy_j"],
                    idle_share_j=energy_calc["idle_share_j"],
                    cost=energy_calc["cost"],
                    tariff_snapshot=energy_calc["tariff_snapshot"],
                    method=energy_calc["method"],
                )
            )
            await persist_db.commit()
    except Exception as exc:
        logger.warning(f"Failed recording /v1/chat/completions telemetry: {exc}")


@router.post("/chat/completions")
async def openai_chat_completions(
    request: ChatCompletionRequest,
    current_user: UserModel = Depends(get_current_user),
):
    """
    OpenAI-compatible Chat Completions endpoint (`POST /v1/chat/completions`):
    - Supports `stream: false` (JSON `chat.completion`) and `stream: true` (`chat.completion.chunk` SSE)
    - Supports `developer` and `tool` roles, `tools` / `tool_choice`, `response_format` (JSON Schema),
      `reasoning_effort`, and `max_completion_tokens`.
    - Optionally runs Kultura server-side MCP tools when `use_mcp_tools=true` and no client `tools` are supplied.
    """
    api_key_id = getattr(current_user, "_api_key_id", None)
    async with async_session_factory() as db:
        await enforce_api_key_budget(db, api_key_id)

    try:
        provider_name, provider, matched_model = await resolve_provider_for_request(
            request.provider, request.model
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    orchestrator.touch()

    preflight_err = await preflight_check_provider(
        provider_name, provider, request.model, orchestrator_obj=orchestrator
    )
    if preflight_err:
        raise HTTPException(status_code=503, detail=preflight_err)

    model_caps = resolve_model_capabilities(
        model_id=request.model,
        provider=provider_name,
        parameter_size=getattr(matched_model, "parameter_size", None) if matched_model else None,
        architecture=getattr(matched_model, "architecture", None) if matched_model else None,
        context_length=getattr(matched_model, "context_length", None) if matched_model else None,
        active_context_length=getattr(matched_model, "active_context_length", None) if matched_model else None,
        supports_vision=getattr(matched_model, "supports_vision", None) if matched_model else None,
        has_chat_template=getattr(matched_model, "has_chat_template", None) if matched_model else None,
        is_base_model=getattr(matched_model, "is_base_model", None) if matched_model else None,
    )

    _think_level, effective_thinking, think_budget, answer_reserve = _resolve_think_params(request, model_caps)
    effective_ctx = request.num_ctx or model_caps.default_context_window
    extra_stop = [request.stop] if isinstance(request.stop, str) else request.stop

    # Client-supplied OpenAI tools take precedence (pass tool_calls back to client);
    # otherwise if use_mcp_tools=true, expose Kultura MCP tools and execute server-side.
    client_tools = request.tools or None
    server_mcp_tools: Optional[List[Dict[str, Any]]] = None
    if not client_tools and request.use_mcp_tools:
        discovered = await mcp_service.list_tools()
        converted = mcp_tools_to_openai_tools(discovered)
        if converted:
            server_mcp_tools = converted

    effective_tools = client_tools or server_mcp_tools
    working_messages: List[Any] = list(request.messages)
    completion_id = f"chatcmpl-{uuid.uuid4().hex[:24]}"
    created_ts = int(time.time())
    include_usage = bool((request.stream_options or {}).get("include_usage"))

    def _build_payload(msgs: List[Any], enable_t: bool = effective_thinking, t_budget: int = think_budget) -> Dict[str, Any]:
        return build_provider_payload(
            messages=msgs,
            model=request.model,
            provider=provider_name,
            system_prompt=request.system_prompt,
            enable_thinking=enable_t,
            reasoning_budget=t_budget,
            temperature=request.temperature if request.temperature is not None else 0.7,
            repeat_penalty=request.repeat_penalty if request.repeat_penalty is not None else 1.1,
            max_tokens=(t_budget + answer_reserve) if enable_t else answer_reserve,
            num_ctx=effective_ctx,
            explicit_num_ctx=request.num_ctx,
            target_supports_vision=model_caps.supports_vision,
            user_id=current_user.id,
            answer_reserve_tokens=answer_reserve,
            response_format=request.response_format,
            tools=effective_tools,
            tool_choice=request.tool_choice if effective_tools else None,
            parallel_tool_calls=request.parallel_tool_calls,
            top_p=request.top_p,
            seed=request.seed,
            extra_stop=extra_stop,
        )

    async def _run_round(payload: Dict[str, Any], t_budget: int) -> Tuple[StreamNormalizer, bool]:
        norm = StreamNormalizer(provider=provider_name, model=request.model, think_budget=t_budget)
        norm.prompt_tokens = estimate_prompt_tokens(payload)
        budget_hit = False
        async for evt, _data, _m in norm.normalize_stream(provider.chat_completion_stream(payload)):
            orchestrator.touch()
            if evt == "think_budget_reached":
                budget_hit = True
                break
        return norm, budget_hit

    if not request.stream:
        req_start = time.time()
        joule_meter.touch_request_start()
        trace_err: Optional[str] = None
        final_norm = StreamNormalizer(provider=provider_name, model=request.model)
        try:
            for round_idx in range(MAX_TOOL_ROUNDS + 1):
                payload = _build_payload(working_messages)
                norm, budget_hit = await _run_round(payload, think_budget if effective_thinking else 0)
                if budget_hit and not norm.full_content and not norm.tool_calls:
                    snippet = "".join(norm.full_thinking).strip()[-2400:]
                    cont_msgs = list(working_messages) + [{
                        "role": "user",
                        "content": f"Your reasoning budget is complete. Immediately provide the final answer:\n\n<reasoning_notes>\n{snippet}\n</reasoning_notes>",
                    }]
                    cont_payload = _build_payload(cont_msgs, enable_t=False, t_budget=0)
                    cont_payload["temperature"] = 0.3
                    norm2, _ = await _run_round(cont_payload, 0)
                    norm2.full_thinking = list(norm.full_thinking)
                    norm2.thinking_tokens = norm.thinking_tokens
                    norm2.prompt_tokens = norm.prompt_tokens
                    norm = norm2
                final_norm = norm

                if norm.tool_calls and server_mcp_tools and round_idx < MAX_TOOL_ROUNDS:
                    _recs, tool_msgs = await execute_tool_calls_safely(norm.tool_calls, user_id=current_user.id)
                    working_messages.append({
                        "role": "assistant",
                        "content": "".join(norm.full_content) or "",
                        "tool_calls": norm.tool_calls,
                    })
                    working_messages.extend(tool_msgs)
                    continue
                break
        except Exception as exc:
            trace_err = translate_inference_error(exc, provider_name, provider)
            raise HTTPException(status_code=502, detail=trace_err)
        finally:
            req_end = time.time()
            joule_meter.touch_request_end()
            await _record_openai_telemetry(
                user_id=current_user.id,
                api_key_id=api_key_id,
                provider_name=provider_name,
                model_name=request.model,
                final_metrics=final_norm.get_metrics_snapshot(),
                req_start_time=req_start,
                req_end_time=req_end,
                trace_error=trace_err,
            )

        metrics = final_norm.get_metrics_snapshot()
        message_obj: Dict[str, Any] = {
            "role": "assistant",
            "content": "".join(final_norm.full_content) if final_norm.full_content else None,
        }
        if final_norm.full_thinking:
            message_obj["reasoning_content"] = "".join(final_norm.full_thinking)
        if final_norm.tool_calls:
            message_obj["tool_calls"] = final_norm.tool_calls
        finish_reason = "tool_calls" if final_norm.tool_calls else (final_norm.finish_reason or "stop")

        return JSONResponse(
            content={
                "id": completion_id,
                "object": "chat.completion",
                "created": created_ts,
                "model": request.model,
                "choices": [
                    {
                        "index": 0,
                        "message": message_obj,
                        "finish_reason": finish_reason,
                    }
                ],
                "usage": {
                    "prompt_tokens": metrics["prompt_tokens"],
                    "completion_tokens": metrics["completion_tokens"] + metrics["thinking_tokens"],
                    "total_tokens": metrics["total_tokens"],
                    "completion_tokens_details": {
                        "reasoning_tokens": metrics["thinking_tokens"],
                    },
                },
            }
        )

    async def openai_sse_stream() -> AsyncGenerator[str, None]:
        req_start = time.time()
        joule_meter.touch_request_start()
        trace_err: Optional[str] = None
        final_norm = StreamNormalizer(provider=provider_name, model=request.model)
        sent_role = False

        try:
            for round_idx in range(MAX_TOOL_ROUNDS + 1):
                payload = _build_payload(working_messages)
                norm = StreamNormalizer(
                    provider=provider_name,
                    model=request.model,
                    think_budget=think_budget if effective_thinking else 0,
                )
                norm.prompt_tokens = estimate_prompt_tokens(payload)
                budget_hit = False

                async for evt, data_json, _m in norm.normalize_stream(provider.chat_completion_stream(payload)):
                    orchestrator.touch()
                    if evt == "think_budget_reached":
                        budget_hit = True
                        break
                    if evt == "retry_needed":
                        continue

                    delta: Dict[str, Any] = {}
                    if not sent_role:
                        delta["role"] = "assistant"
                        sent_role = True

                    parsed = json.loads(data_json)
                    if evt == "content" and parsed.get("chunk"):
                        delta["content"] = parsed["chunk"]
                    elif evt == "thinking" and parsed.get("chunk"):
                        delta["reasoning_content"] = parsed["chunk"]
                    elif evt == "tool_call_delta":
                        delta["tool_calls"] = parsed
                    else:
                        continue

                    chunk_obj = {
                        "id": completion_id,
                        "object": "chat.completion.chunk",
                        "created": created_ts,
                        "model": request.model,
                        "choices": [{"index": 0, "delta": delta, "finish_reason": None}],
                    }
                    yield f"data: {json.dumps(chunk_obj)}\n\n"

                if budget_hit and not norm.full_content and not norm.tool_calls:
                    snippet = "".join(norm.full_thinking).strip()[-2400:]
                    cont_msgs = list(working_messages) + [{
                        "role": "user",
                        "content": f"Your reasoning budget is complete. Immediately provide the final answer:\n\n<reasoning_notes>\n{snippet}\n</reasoning_notes>",
                    }]
                    cont_payload = _build_payload(cont_msgs, enable_t=False, t_budget=0)
                    cont_payload["temperature"] = 0.3
                    norm2 = StreamNormalizer(provider=provider_name, model=request.model, think_budget=0)
                    norm2.full_thinking = list(norm.full_thinking)
                    norm2.thinking_tokens = norm.thinking_tokens
                    norm2.prompt_tokens = norm.prompt_tokens
                    async for evt2, data_json2, _m2 in norm2.normalize_stream(provider.chat_completion_stream(cont_payload)):
                        orchestrator.touch()
                        if evt2 == "content":
                            p2 = json.loads(data_json2)
                            if p2.get("chunk"):
                                d2: Dict[str, Any] = {"content": p2["chunk"]}
                                if not sent_role:
                                    d2["role"] = "assistant"
                                    sent_role = True
                                yield f"data: {json.dumps({'id': completion_id, 'object': 'chat.completion.chunk', 'created': created_ts, 'model': request.model, 'choices': [{'index': 0, 'delta': d2, 'finish_reason': None}]})}\n\n"
                    norm = norm2

                final_norm = norm
                if norm.tool_calls and server_mcp_tools and round_idx < MAX_TOOL_ROUNDS:
                    _recs, tool_msgs = await execute_tool_calls_safely(norm.tool_calls, user_id=current_user.id)
                    working_messages.append({
                        "role": "assistant",
                        "content": "".join(norm.full_content) or "",
                        "tool_calls": norm.tool_calls,
                    })
                    working_messages.extend(tool_msgs)
                    continue
                break

            finish_reason = "tool_calls" if final_norm.tool_calls else (final_norm.finish_reason or "stop")
            yield f"data: {json.dumps({'id': completion_id, 'object': 'chat.completion.chunk', 'created': created_ts, 'model': request.model, 'choices': [{'index': 0, 'delta': {}, 'finish_reason': finish_reason}]})}\n\n"

            if include_usage:
                m = final_norm.get_metrics_snapshot()
                yield f"data: {json.dumps({'id': completion_id, 'object': 'chat.completion.chunk', 'created': created_ts, 'model': request.model, 'choices': [], 'usage': {'prompt_tokens': m['prompt_tokens'], 'completion_tokens': m['completion_tokens'] + m['thinking_tokens'], 'total_tokens': m['total_tokens']}})}\n\n"

            yield "data: [DONE]\n\n"
        except Exception as exc:
            trace_err = translate_inference_error(exc, provider_name, provider)
            yield f"data: {json.dumps({'error': {'message': trace_err, 'type': 'server_error'}})}\n\n"
            yield "data: [DONE]\n\n"
        finally:
            req_end = time.time()
            joule_meter.touch_request_end()
            await _record_openai_telemetry(
                user_id=current_user.id,
                api_key_id=api_key_id,
                provider_name=provider_name,
                model_name=request.model,
                final_metrics=final_norm.get_metrics_snapshot(),
                req_start_time=req_start,
                req_end_time=req_end,
                trace_error=trace_err,
            )

    return StreamingResponse(
        openai_sse_stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "Connection": "keep-alive", "X-Accel-Buffering": "no"},
    )
