"""
Kultura Concurrent Sidecar Health Probing Service
Uses asyncio.gather with a strict 2.0s per-sidecar timeout to inspect:
- RAG Embeddings (HF TEI /health & /info): model_id + vector dimension
- Whisper STT (/health): active compute device (cuda vs cpu) + model
- Kokoro TTS (/health & /v1/audio/voices): readiness + voices count
- MCP Gateway (/health & /tools): active tool count + schemas (filtered on KULTURA_OFFLINE)
Never raises unhandled errors on unreachable containers; returns clean offline payloads.
"""

import asyncio
from typing import Any, Dict, List, Optional
import httpx

from config import settings
from services.mcp_service import OUTBOUND_TOOL_KEYWORDS

PROBE_TIMEOUT_SEC = 2.0


async def _probe_first_reachable(candidates: tuple[str, ...], path: str) -> tuple[Optional[str], Optional[httpx.Response], Optional[str]]:
    last_err = "Unreachable"
    async with httpx.AsyncClient(timeout=PROBE_TIMEOUT_SEC) as client:
        for base in candidates:
            clean = base.rstrip("/")
            try:
                res = await client.get(f"{clean}{path}")
                if res.status_code < 500:
                    return clean, res, None
                last_err = f"HTTP {res.status_code}"
            except httpx.TimeoutException:
                last_err = "Probe timed out (2.0s)"
            except Exception as exc:
                last_err = type(exc).__name__
    return None, None, last_err


async def _probe_embeddings() -> Dict[str, Any]:
    base, res, err = await _probe_first_reachable((settings.EMBEDDINGS_BASE_URL, settings.LOCAL_EMBEDDINGS_URL), "/health")
    if not base:
        return {"status": "offline", "available": False, "endpoint": None, "model": None, "dimension": None, "fallback_active": True, "error": err or "Offline"}
    model_id = "BAAI/bge-small-en-v1.5"
    dim: Optional[int] = 384
    if res and res.headers.get("content-type", "").startswith("application/json"):
        data = res.json()
        model_id = data.get("model") or data.get("model_id") or model_id
        if isinstance(data.get("dimension"), int):
            dim = data["dimension"]
    # Also inspect /info (standard HuggingFace TEI endpoint) when available
    try:
        async with httpx.AsyncClient(timeout=PROBE_TIMEOUT_SEC) as client:
            info = await client.get(f"{base}/info")
            if info.status_code == 200:
                ij = info.json()
                model_id = ij.get("model_id") or model_id
                if isinstance(ij.get("max_input_length"), int) and isinstance(ij.get("dimension"), int):
                    dim = ij["dimension"]
    except Exception:
        pass
    return {"status": "online", "available": True, "endpoint": base, "model": model_id, "dimension": dim, "fallback_active": False, "error": None}


async def _probe_whisper() -> Dict[str, Any]:
    base, res, err = await _probe_first_reachable((settings.WHISPER_BASE_URL, settings.LOCAL_WHISPER_URL), "/health")
    if not base:
        base, res, err = await _probe_first_reachable((settings.WHISPER_BASE_URL, settings.LOCAL_WHISPER_URL), "/openapi.json")
    if not base:
        return {"status": "offline", "available": False, "endpoint": None, "device": None, "model": None, "error": err or "Offline"}
    device = "cpu"
    model = "base"
    if res and res.headers.get("content-type", "").startswith("application/json"):
        data = res.json()
        device = str(data.get("device") or "cpu")
        model = str(data.get("model") or model)
    return {"status": "online", "available": True, "endpoint": base, "device": device, "model": model, "error": None}


async def _probe_kokoro() -> Dict[str, Any]:
    base, _, err = await _probe_first_reachable((settings.KOKORO_BASE_URL, settings.LOCAL_KOKORO_URL), "/health")
    if not base:
        return {"status": "offline", "available": False, "endpoint": None, "default_voice": "af_heart", "voices_count": 0, "error": err or "Offline"}
    voices: List[str] = []
    try:
        async with httpx.AsyncClient(timeout=PROBE_TIMEOUT_SEC) as client:
            vres = await client.get(f"{base}/v1/audio/voices")
            if vres.status_code == 200:
                vj = vres.json()
                voices = vj.get("voices", []) if isinstance(vj, dict) else (vj if isinstance(vj, list) else [])
    except Exception:
        pass
    return {"status": "online", "available": True, "endpoint": base, "default_voice": "af_heart", "voices_count": len(voices), "error": None}


async def _probe_mcp() -> Dict[str, Any]:
    base, _, err = await _probe_first_reachable((settings.MCP_BASE_URL, settings.LOCAL_MCP_URL), "/health")
    if not base:
        return {"status": "offline", "available": False, "endpoint": None, "tools_count": 0, "tools": [], "offline_mode": settings.KULTURA_OFFLINE, "error": err or "Offline"}
    tools: List[Dict[str, Any]] = []
    try:
        async with httpx.AsyncClient(timeout=PROBE_TIMEOUT_SEC) as client:
            tres = await client.get(f"{base}/tools")
            if tres.status_code == 200:
                raw = tres.json()
                tools = raw if isinstance(raw, list) else raw.get("tools", [])
                if settings.KULTURA_OFFLINE:
                    tools = [t for t in tools if not any(kw in str(t.get("name", "")).lower() for kw in OUTBOUND_TOOL_KEYWORDS)]
    except Exception:
        pass
    return {"status": "online", "available": True, "endpoint": base, "tools_count": len(tools), "tools": tools, "offline_mode": settings.KULTURA_OFFLINE, "error": None}


async def collect_sidecar_health() -> Dict[str, Any]:
    """Run all sidecar probes concurrently with bounded 2s timeouts and structured fallback."""
    emb, whisp, kok, mcp = await asyncio.gather(
        _probe_embeddings(),
        _probe_whisper(),
        _probe_kokoro(),
        _probe_mcp(),
        return_exceptions=True,
    )

    def _safe(res: Any, fallback_name: str) -> Dict[str, Any]:
        if isinstance(res, dict):
            return res
        return {"status": "offline", "available": False, "endpoint": None, "error": f"{fallback_name} probe failed: {res}"}

    return {
        "embeddings": _safe(emb, "embeddings"),
        "whisper": _safe(whisp, "whisper"),
        "kokoro": _safe(kok, "kokoro"),
        "mcp": _safe(mcp, "mcp"),
    }
