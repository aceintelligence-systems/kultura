"""Async client for the Kultura Host Bridge (LM Studio / Jan lifecycle)."""

import logging
from typing import Any, Dict, List, Optional, Tuple
import httpx

from config import settings

logger = logging.getLogger("kultura.host_bridge_client")


def _bridge_headers() -> dict:
    headers = {"Accept": "application/json"}
    if settings.HOST_BRIDGE_TOKEN:
        headers["X-Bridge-Token"] = settings.HOST_BRIDGE_TOKEN
    return headers


async def _call_bridge(method: str, path: str, timeout: float = 75.0) -> Tuple[bool, Optional[str]]:
    url = f"{settings.HOST_BRIDGE_URL.rstrip('/')}{path}"
    try:
        async with httpx.AsyncClient(timeout=timeout) as client:
            resp = await client.request(method, url, headers=_bridge_headers())
        try:
            data = resp.json()
        except Exception:
            data = {}
        if resp.status_code == 200 and data.get("ok", True):
            return True, None
        detail = data.get("detail") or resp.text or f"HTTP {resp.status_code}"
        logger.warning(f"Host bridge {method} {path} failed ({resp.status_code}): {detail}")
        return False, str(detail)
    except Exception as e:
        msg = (
            f"Host bridge unreachable at {settings.HOST_BRIDGE_URL} ({e}). "
            "Start scripts/host_bridge.py on the host to control desktop runtimes."
        )
        logger.warning(msg)
        return False, msg


async def bridge_health(provider_id: str) -> Tuple[bool, Optional[str]]:
    return await _call_bridge("GET", f"/providers/{provider_id}/health", timeout=5.0)


async def bridge_start(provider_id: str) -> Tuple[bool, Optional[str]]:
    return await _call_bridge("POST", f"/providers/{provider_id}/start", timeout=75.0)


async def bridge_stop(provider_id: str) -> Tuple[bool, Optional[str]]:
    return await _call_bridge("POST", f"/providers/{provider_id}/stop", timeout=60.0)


async def bridge_unload(provider_id: str) -> Tuple[bool, Optional[str]]:
    return await _call_bridge("POST", f"/providers/{provider_id}/unload", timeout=60.0)


async def bridge_gpu_processes() -> List[Dict[str, Any]]:
    """Fetch real host GPU compute-process VRAM attribution from the bridge."""
    url = f"{settings.HOST_BRIDGE_URL.rstrip('/')}/gpu/processes"
    try:
        async with httpx.AsyncClient(timeout=3.0) as client:
            resp = await client.get(url, headers=_bridge_headers())
        if resp.status_code == 200:
            data = resp.json()
            processes = data.get("processes")
            if isinstance(processes, list):
                return processes
    except Exception as e:
        logger.debug(f"Host bridge GPU process telemetry unavailable: {e}")
    return []
