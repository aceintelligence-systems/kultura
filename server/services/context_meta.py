"""
Kultura Model Context Window Metadata Service
Reads real native context lengths from GGUF binary headers and live inference engines
(Ollama, llama.cpp, KoboldCpp, LM Studio, Jan) with lightweight caching.
"""

import logging
import struct
from pathlib import Path
from typing import Any, Dict, Optional, Tuple
import httpx

logger = logging.getLogger("kultura.services.context_meta")

_GGUF_CACHE: Dict[str, Tuple[float, Dict[str, Any]]] = {}
_OLLAMA_SHOW_CACHE: Dict[str, Dict[str, Any]] = {}

_GGUF_SCALAR_SIZES = {0: 1, 1: 1, 2: 2, 3: 2, 4: 4, 5: 4, 6: 4, 7: 1, 10: 8, 11: 8, 12: 8}


def _skip_or_read_gguf_val(f, vtype: int) -> Any:
    if vtype == 4:
        return struct.unpack("<I", f.read(4))[0]
    if vtype == 5:
        return struct.unpack("<i", f.read(4))[0]
    if vtype == 10:
        return struct.unpack("<Q", f.read(8))[0]
    if vtype == 11:
        return struct.unpack("<q", f.read(8))[0]
    if vtype == 8:
        slen = struct.unpack("<Q", f.read(8))[0]
        if slen > 1024 * 1024:
            f.seek(slen, 1)
            return ""
        return f.read(slen).decode("utf-8", errors="replace")
    if vtype in _GGUF_SCALAR_SIZES:
        f.seek(_GGUF_SCALAR_SIZES[vtype], 1)
        return None
    if vtype == 9:
        etype = struct.unpack("<I", f.read(4))[0]
        cnt = struct.unpack("<Q", f.read(8))[0]
        if etype in _GGUF_SCALAR_SIZES:
            f.seek(_GGUF_SCALAR_SIZES[etype] * cnt, 1)
        else:
            for _ in range(min(cnt, 200000)):
                _skip_or_read_gguf_val(f, etype)
        return None
    raise ValueError(f"Unsupported GGUF metadata type: {vtype}")


def read_gguf_context_meta(path: Path) -> Dict[str, Any]:
    """Read native architecture, parameter label, chat template presence, and context_length from a GGUF file header."""
    empty: Dict[str, Any] = {
        "context_length": None,
        "architecture": None,
        "parameter_size": None,
        "has_chat_template": None,
    }
    try:
        stat = path.stat()
        key = str(path)
        cached = _GGUF_CACHE.get(key)
        if cached and cached[0] == stat.st_mtime:
            return cached[1]

        result = dict(empty)
        with open(path, "rb") as f:
            if f.read(4) != b"GGUF":
                return empty
            _ver = struct.unpack("<I", f.read(4))[0]
            _tc = struct.unpack("<Q", f.read(8))[0]
            kv_count = struct.unpack("<Q", f.read(8))[0]
            for _ in range(min(kv_count, 512)):
                klen = struct.unpack("<Q", f.read(8))[0]
                if klen > 4096:
                    break
                k = f.read(klen).decode("utf-8", errors="replace")
                vt = struct.unpack("<I", f.read(4))[0]
                val = _skip_or_read_gguf_val(f, vt)
                if k == "general.architecture" and isinstance(val, str):
                    result["architecture"] = val
                elif k == "general.size_label" and isinstance(val, str):
                    result["parameter_size"] = val
                elif k == "tokenizer.chat_template" and isinstance(val, str):
                    result["has_chat_template"] = bool(val.strip())
                elif k.endswith(".context_length") and isinstance(val, int) and val > 0:
                    result["context_length"] = val
                if (
                    result["architecture"]
                    and result["parameter_size"]
                    and result["context_length"]
                    and result["has_chat_template"] is not None
                ):
                    break

        _GGUF_CACHE[key] = (stat.st_mtime, result)
        return result
    except Exception as e:
        logger.debug(f"GGUF metadata inspect failed for {path.name}: {e}")
        return empty


async def fetch_ollama_model_meta(client: httpx.AsyncClient, base_url: str, model_tag: str, details: Dict[str, Any]) -> Dict[str, Any]:
    """Extract Ollama native context_length & architecture from /api/tags details or cached /api/show."""
    meta = {
        "context_length": details.get("context_length") if isinstance(details.get("context_length"), int) else None,
        "architecture": details.get("family"),
        "parameter_size": details.get("parameter_size"),
        "quantization_level": details.get("quantization_level"),
    }
    if meta["context_length"]:
        return meta

    cached = _OLLAMA_SHOW_CACHE.get(model_tag)
    if cached:
        return {**meta, **{k: v for k, v in cached.items() if v is not None}}

    try:
        resp = await client.post(f"{base_url}/api/show", json={"name": model_tag})
        if resp.status_code == 200:
            data = resp.json()
            info = data.get("model_info", {}) or {}
            arch = info.get("general.architecture") or meta["architecture"]
            ctx_len = None
            for k, v in info.items():
                if k.endswith(".context_length") and isinstance(v, int) and v > 0:
                    ctx_len = v
                    break
            # Extract chat template presence for base/instruct model detection
            template = data.get("template") or data.get("system_template") or ""
            resolved = {
                "context_length": ctx_len,
                "architecture": arch,
                "parameter_size": meta["parameter_size"] or info.get("general.size_label"),
                "quantization_level": meta["quantization_level"],
                "template": template,
            }
            _OLLAMA_SHOW_CACHE[model_tag] = resolved
            return resolved
    except Exception as e:
        logger.debug(f"Ollama /api/show lookup failed for {model_tag}: {e}")

    return meta


async def fetch_lmstudio_v0_meta(client: httpx.AsyncClient, base_url: str) -> Dict[str, Dict[str, Any]]:
    """Query LM Studio native /api/v0/models for max_context_length & loaded_context_length."""
    meta_map: Dict[str, Dict[str, Any]] = {}
    try:
        resp = await client.get(f"{base_url}/api/v0/models")
        if resp.status_code == 200:
            for item in resp.json().get("data", []):
                mid = item.get("id")
                if not mid:
                    continue
                meta_map[mid] = {
                    "context_length": item.get("max_context_length"),
                    "active_context_length": item.get("loaded_context_length"),
                    "architecture": item.get("arch"),
                    "quantization_level": item.get("quantization"),
                    "state": item.get("state"),
                }
    except Exception:
        pass
    return meta_map
