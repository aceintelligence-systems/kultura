import asyncio
import logging
from typing import List, Optional, AsyncGenerator, Dict, Any
import httpx

from config import settings
from schemas.provider_schemas import ModelInfo
from services.docker_manager import docker_manager
from services.providers.base import BaseProvider

logger = logging.getLogger("kultura.provider.ollama")


def _ollama_name_matches(candidate: str, target: str) -> bool:
    """Compare Ollama model tags while treating a missing ':latest' tag as equivalent."""
    def _normalize(value: str) -> str:
        low = (value or "").strip().lower()
        if low.startswith("library/"):
            low = low.split("/", 1)[1]
        if low and ":" not in low:
            low = f"{low}:latest"
        return low

    return _normalize(candidate) == _normalize(target)


class OllamaProvider(BaseProvider):
    @property
    def name(self) -> str:
        return "ollama"

    def get_base_url(self) -> str:
        return settings.OLLAMA_BASE_URL

    def _managed_container_exists_and_stopped(self) -> bool:
        """When the managed Docker Ollama container exists but is stopped, never fall back to a host daemon."""
        if not self.container_name:
            return False
        try:
            status = docker_manager.get_container_status(self.container_name)
        except Exception:
            return False
        return bool(status.get("exists")) and not bool(status.get("running"))

    async def _find_healthy_url(self) -> Optional[str]:
        if self._managed_container_exists_and_stopped():
            return None
        # Prefer the managed container URL; only check host/local daemons when no container is present.
        container_present = bool(self.container_name) and docker_manager.get_container_status(self.container_name).get("exists")
        candidates = (
            [settings.OLLAMA_BASE_URL]
            if container_present
            else [settings.OLLAMA_BASE_URL, "http://host.docker.internal:11434", settings.LOCAL_OLLAMA_URL]
        )
        for url in dict.fromkeys(candidates):
            try:
                async with httpx.AsyncClient(timeout=1.5) as client:
                    if (await client.get(f"{url}/api/version")).status_code == 200:
                        return url
            except Exception:
                pass
        return None

    async def _resolve_url(self) -> str:
        return (await self._find_healthy_url()) or settings.OLLAMA_BASE_URL

    async def check_health(self) -> bool:
        return (await self._find_healthy_url()) is not None

    async def inspect_model(self, model: str) -> Dict[str, Any]:
        """Verify a model exists (POST /api/show) and is resident in VRAM (GET /api/ps)."""
        result: Dict[str, Any] = {
            "available": False,
            "exists": False,
            "resident": False,
            "has_chat_template": None,
            "detail": "Ollama model inspection unavailable",
        }
        if not model:
            result["detail"] = "No model selected"
            return result

        base_url = await self._resolve_url()
        try:
            async with httpx.AsyncClient(timeout=2.5) as client:
                show_resp = await client.post(f"{base_url}/api/show", json={"name": model})
                if show_resp.status_code in (400, 404, 422):
                    show_resp = await client.post(f"{base_url}/api/show", json={"model": model})
                if show_resp.status_code == 200:
                    result["available"] = True
                    show_data = show_resp.json() or {}
                    template = show_data.get("template") or show_data.get("system_template")
                    if isinstance(template, str):
                        result["has_chat_template"] = bool(template.strip())
                    elif isinstance(show_data.get("capabilities"), list):
                        caps = {str(c).lower() for c in show_data["capabilities"]}
                        if caps:
                            result["has_chat_template"] = bool(caps & {"chat", "completion"})
                    result["exists"] = True
                else:
                    result["available"] = show_resp.status_code not in (400, 404, 422)
                    result["detail"] = f"/api/show returned HTTP {show_resp.status_code}"
                    return result

                if not result["exists"]:
                    return result

                ps_resp = await client.get(f"{base_url}/api/ps")
                if ps_resp.status_code != 200:
                    result["detail"] = f"/api/show OK; /api/ps returned HTTP {ps_resp.status_code}"
                    return result

                loaded = ps_resp.json().get("models", []) or []
                for pm in loaded:
                    names = [pm.get("name"), pm.get("model")]
                    if any(
                        isinstance(n, str) and _ollama_name_matches(n, model)
                        for n in names
                    ):
                        result["resident"] = True
                        size_vram = pm.get("size_vram") or pm.get("size") or 0
                        if isinstance(size_vram, (int, float)) and size_vram > 0:
                            result["vram_mb"] = round(size_vram / (1024 * 1024), 1)
                        break
                if result["resident"]:
                    vram_note = (
                        f" ({result['vram_mb']:.0f} MB VRAM)" if result.get("vram_mb") else ""
                    )
                    result["detail"] = f"/api/show OK; resident in /api/ps{vram_note}"
                else:
                    result["detail"] = "/api/show OK but model is not resident in /api/ps"
        except Exception as exc:
            result["detail"] = f"Ollama inspection failed: {str(exc)[:140]}"
        return result

    async def list_models(self) -> List[ModelInfo]:
        from services.context_meta import fetch_ollama_model_meta

        models: List[ModelInfo] = []
        base_url = await self._resolve_url()
        active_ctx: Dict[str, Optional[int]] = {}
        try:
            async with httpx.AsyncClient(timeout=2.5) as client:
                try:
                    ps_resp = await client.get(f"{base_url}/api/ps")
                    if ps_resp.status_code == 200:
                        for pm in ps_resp.json().get("models", []):
                            if pm.get("name"):
                                active_ctx[pm["name"]] = pm.get("context_length")
                except Exception:
                    pass
                resp = await client.get(f"{base_url}/api/tags")
                if resp.status_code == 200:
                    for m in resp.json().get("models", []):
                        name = m.get("name", "")
                        details = m.get("details", {}) or {}
                        caps = [str(c).lower() for c in (m.get("capabilities") or [])]
                        meta = await fetch_ollama_model_meta(client, base_url, name, details)
                        is_active = name in active_ctx
                        supports_vision = (
                            "vision" in caps
                            or bool(meta.get("supports_vision"))
                            or any(tok in name.lower() for tok in ("vision", "-vl", "llava", "minicpm-v"))
                        )
                        models.append(
                            ModelInfo(
                                id=name,
                                name=name,
                                provider=self.name,
                                size_bytes=m.get("size"),
                                format="ollama",
                                is_active=is_active,
                                supports_vision=supports_vision,
                                context_length=meta.get("context_length"),
                                active_context_length=active_ctx.get(name) if is_active else None,
                                architecture=meta.get("architecture"),
                                parameter_size=meta.get("parameter_size"),
                                quantization_level=meta.get("quantization_level"),
                                has_chat_template=bool(meta.get("template")),
                                is_base_model=(
                                    not bool(meta.get("template"))
                                    or "-base" in name.lower()
                                    or "-pt" in name.lower()
                                ),
                            )
                        )
        except Exception as e:
            logger.debug(f"Failed to query Ollama tags: {e}")
        return models


    async def unload(self, model: Optional[str] = None) -> bool:
        base_url = await self._resolve_url()
        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                # Fetch all loaded models if not specified
                targets = [model] if model else []
                if not targets:
                    ps = await client.get(f"{base_url}/api/ps")
                    if ps.status_code == 200:
                        targets = [m.get("name") for m in ps.json().get("models", [])]

                for target in targets:
                    if target:
                        logger.info(f"Unloading Ollama model: {target} (keep_alive=0)")
                        await client.post(
                            f"{base_url}/api/generate",
                            json={"model": target, "keep_alive": 0},
                        )
            return True
        except Exception as e:
            logger.warning(f"Failed to unload Ollama model: {e}")
            return False

    async def load(self, model: str, mmproj: Optional[str] = None) -> AsyncGenerator[Dict[str, str], None]:
        # Step 1: Ensure container is running if docker is available
        status = docker_manager.get_container_status(self.container_name)
        if not status.get("running"):
            yield {"step": "starting_container", "message": f"Starting {self.display_name} container..."}
            await docker_manager.start_container(self.container_name)
            # Wait for service to become responsive
            for _ in range(30):
                if await self.check_health():
                    break
                await asyncio.sleep(0.5)

        base_url = await self._resolve_url()
        yield {"step": "loading_weights_to_vram", "message": f"Loading {model} weights into GPU VRAM..."}

        # Step 2: Trigger preload with 10m keep_alive (use /api/embed for embedding-only models)
        err_msg = None
        is_embed_name = any(tok in model.lower() for tok in ("embed", "bge-", "e5-"))
        try:
            async with httpx.AsyncClient(timeout=120.0) as client:
                if not is_embed_name:
                    resp = await client.post(
                        f"{base_url}/api/generate",
                        json={"model": model, "keep_alive": "10m"},
                    )
                    if resp.status_code == 200:
                        yield {"step": "ready", "message": f"{model} is ready in VRAM"}
                        return
                    try:
                        err_msg = resp.json().get("error") or resp.text
                    except Exception:
                        err_msg = resp.text or f"HTTP {resp.status_code}"
                    if "does not support generate" not in str(err_msg).lower():
                        logger.error(f"Ollama load failed ({resp.status_code}) for {model}: {err_msg}")
                        yield {"step": "error", "message": f"Failed to load {model} in Ollama: {err_msg or 'unknown error'}"}
                        return

                embed_resp = await client.post(
                    f"{base_url}/api/embed",
                    json={"model": model, "input": "warmup", "keep_alive": "10m"},
                )
                if embed_resp.status_code == 200:
                    yield {"step": "ready", "message": f"{model} embedding weights ready in VRAM"}
                    return
                try:
                    err_msg = embed_resp.json().get("error") or embed_resp.text
                except Exception:
                    err_msg = embed_resp.text or f"HTTP {embed_resp.status_code}"
                logger.error(f"Ollama embed load failed ({embed_resp.status_code}) for {model}: {err_msg}")
        except Exception as e:
            err_msg = str(e)
            logger.error(f"Error loading model in Ollama: {e}")

        yield {"step": "error", "message": f"Failed to load {model} in Ollama: {err_msg or 'unknown error'}"}

    async def chat_completion_stream(self, payload: Dict[str, Any]) -> AsyncGenerator[str, None]:
        import json
        base_url = await self._resolve_url()
        url = f"{base_url}/api/chat"
        stream_timeout = httpx.Timeout(connect=10.0, read=60.0, write=10.0, pool=10.0)

        # Convert OpenAI multimodal content arrays into native Ollama {content, images} messages
        ollama_messages: List[Dict[str, Any]] = []
        for raw_msg in payload.get("messages", []):
            role = raw_msg.get("role", "user")
            raw_content = raw_msg.get("content", "")
            if isinstance(raw_content, list):
                text_parts: List[str] = []
                images_b64: List[str] = []
                for part in raw_content:
                    if not isinstance(part, dict):
                        continue
                    ptype = part.get("type")
                    if ptype == "text":
                        txt = str(part.get("text") or "")
                        if txt:
                            text_parts.append(txt)
                    elif ptype == "image_url":
                        url_val = str((part.get("image_url") or {}).get("url") or "")
                        if url_val:
                            b64 = url_val.split(",", 1)[1] if "," in url_val else url_val
                            images_b64.append(b64)
                msg_entry: Dict[str, Any] = {
                    "role": role,
                    "content": "\n".join(text_parts) if text_parts else "",
                }
                if images_b64:
                    msg_entry["images"] = images_b64
                ollama_messages.append(msg_entry)
            else:
                msg_entry = {"role": role, "content": str(raw_content or "")}
                if raw_msg.get("tool_calls"):
                    msg_entry["tool_calls"] = raw_msg["tool_calls"]
                if raw_msg.get("name"):
                    msg_entry["tool_name"] = raw_msg["name"]
                ollama_messages.append(msg_entry)

        # Build native Ollama chat payload to strictly honor "think": False/True, tools & format
        ollama_payload: Dict[str, Any] = {
            "model": payload.get("model"),
            "messages": ollama_messages,
            "stream": True,
            "options": payload.get("options", {}),
        }
        if "think" in payload:
            ollama_payload["think"] = payload["think"]
        if payload.get("tools"):
            ollama_payload["tools"] = payload["tools"]
        rf = payload.get("response_format")
        if isinstance(rf, dict):
            rf_type = rf.get("type")
            if rf_type == "json_object":
                ollama_payload["format"] = "json"
            elif rf_type == "json_schema":
                schema_def = (rf.get("json_schema") or {}).get("schema")
                if schema_def:
                    ollama_payload["format"] = schema_def

        async with httpx.AsyncClient(timeout=stream_timeout) as client:
            async with client.stream("POST", url, json=ollama_payload) as response:
                if response.status_code != 200:
                    err_body = await response.aread()
                    yield f"data: {{\"error\": \"Ollama error: {err_body.decode('utf-8', errors='ignore')}\"}}\n\n"
                    return

                async for line in response.aiter_lines():
                    if not line:
                        continue
                    try:
                        chunk = json.loads(line)
                        msg = chunk.get("message", {})
                        thinking_chunk = msg.get("thinking")
                        content_chunk = msg.get("content")
                        tool_calls = msg.get("tool_calls")
                        delta: Dict[str, Any] = {}
                        if thinking_chunk:
                            delta["reasoning"] = thinking_chunk
                        if content_chunk:
                            delta["content"] = content_chunk
                        if isinstance(tool_calls, list) and tool_calls:
                            normalized_tcs = []
                            for idx, tc in enumerate(tool_calls):
                                fn = (tc.get("function") or {}) if isinstance(tc, dict) else {}
                                args = fn.get("arguments", {})
                                args_str = args if isinstance(args, str) else json.dumps(args)
                                normalized_tcs.append({
                                    "index": idx,
                                    "id": tc.get("id") or f"call_{idx}",
                                    "type": "function",
                                    "function": {
                                        "name": fn.get("name", ""),
                                        "arguments": args_str,
                                    },
                                })
                            delta["tool_calls"] = normalized_tcs

                        finish_r = None
                        if chunk.get("done"):
                            finish_r = "tool_calls" if tool_calls else "stop"

                        openai_chunk: Dict[str, Any] = {
                            "choices": [
                                {
                                    "delta": delta,
                                    "finish_reason": finish_r,
                                }
                            ]
                        }
                        if chunk.get("done"):
                            openai_chunk["usage"] = {
                                "prompt_tokens": chunk.get("prompt_eval_count", 0),
                                "completion_tokens": chunk.get("eval_count", 0),
                            }
                        yield f"data: {json.dumps(openai_chunk)}\n\n"
                    except Exception:
                        continue

                yield "data: [DONE]\n\n"
