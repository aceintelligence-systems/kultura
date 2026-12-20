"""
Kultura Inference Pre-Flight & Graceful Error Translation Router
Verifies Docker engine health (200ms timeout) and VRAM model readiness before opening
upstream inference streams, and translates network/DNS/socket errors into clean SSE messages.
"""

import asyncio
import logging
import socket
from typing import Any, Optional

import httpx

from core.config import settings
from core.registry import get_display_name, is_docker_provider
from services.docker_manager import docker_manager

logger = logging.getLogger("kultura.services.inference_router")

PREFLIGHT_HEALTH_TIMEOUT_S = settings.PREFLIGHT_HEALTH_TIMEOUT_S


def _display_name(provider_name: str, provider_obj: Optional[Any] = None) -> str:
    if provider_obj is not None and getattr(provider_obj, "display_name", None):
        return str(provider_obj.display_name)
    return get_display_name(provider_name)


def format_provider_offline_message(provider_name: str, provider_obj: Optional[Any] = None) -> str:
    label = _display_name(provider_name, provider_obj)
    if is_docker_provider(provider_name):
        return (
            f"[Provider Offline: {label} container is not running. "
            "Toggle it ON in the top-left provider menu.]"
        )
    return (
        f"[Provider Offline: {label} local server is not reachable. "
        "Connect it in the top-left provider menu.]"
    )


def format_no_model_loaded_message() -> str:
    return "[No Model Loaded: Click 'Load Model' in the top bar before sending a prompt.]"


def translate_inference_error(
    exc: BaseException,
    provider_name: str,
    provider_obj: Optional[Any] = None,
) -> str:
    """Convert raw transport/DNS/socket exceptions into user-friendly actionable messages."""
    from services.oom_fallback import format_oom_message, is_oom_error

    err_str = str(exc)
    if is_oom_error(exc) or is_oom_error(err_str):
        model_name = ""
        try:
            from services.orchestrator import orchestrator
            model_name = getattr(orchestrator, "active_model", "") or ""
        except Exception:
            pass
        return format_oom_message(
            _display_name(provider_name, provider_obj),
            model_name or "model",
        )

    if isinstance(
        exc,
        (
            socket.gaierror,
            httpx.ConnectError,
            httpx.ConnectTimeout,
            asyncio.TimeoutError,
            ConnectionError,
            OSError,
        ),
    ):
        return format_provider_offline_message(provider_name, provider_obj)

    cause = getattr(exc, "__cause__", None) or getattr(exc, "__context__", None)
    if isinstance(cause, (socket.gaierror, httpx.ConnectError, httpx.ConnectTimeout, OSError)):
        return format_provider_offline_message(provider_name, provider_obj)

    lowered = err_str.lower()
    if any(
        needle in lowered
        for needle in (
            "temporary failure in name resolution",
            "name or service not known",
            "connection refused",
            "all connection attempts failed",
            "connecterror",
            "connecttimeout",
            "errno -3",
            "errno -2",
        )
    ):
        return format_provider_offline_message(provider_name, provider_obj)

    return err_str


async def preflight_check_provider(
    provider_name: str,
    provider_obj: Any,
    model_name: Optional[str],
    orchestrator_obj: Optional[Any] = None,
) -> Optional[str]:
    """
    Fast pre-flight readiness gate before dispatching inference.
    Returns None if ready, or a human-readable error message string.
    """
    # Gateway-level mutual exclusion: a provider deliberately taken offline stays offline.
    from services.provider_manager import provider_manager
    if provider_manager.is_bridge_disconnected(provider_name):
        return format_provider_offline_message(provider_name, provider_obj)

    if is_docker_provider(provider_name) and provider_obj.container_name:
        if docker_manager.is_available():
            cstatus = docker_manager.get_container_status(provider_obj.container_name)
            if not cstatus.get("running", False):
                return format_provider_offline_message(provider_name, provider_obj)

    # Fast 200ms health check against provider endpoint
    try:
        is_healthy = await asyncio.wait_for(
            provider_obj.check_health(),
            timeout=PREFLIGHT_HEALTH_TIMEOUT_S,
        )
    except Exception as exc:
        logger.debug("Pre-flight health probe failed for %s: %s", provider_name, exc)
        return translate_inference_error(exc, provider_name, provider_obj)

    if not is_healthy:
        return format_provider_offline_message(provider_name, provider_obj)

    if not model_name or not str(model_name).strip():
        return format_no_model_loaded_message()

    # Check live VRAM / orchestrator residency
    if orchestrator_obj is not None:
        try:
            vram_status = await asyncio.wait_for(
                orchestrator_obj.get_vram_status(),
                timeout=0.5,
            )
            loaded = getattr(vram_status, "loaded_models", None) or []
            has_provider_model = any(
                getattr(entry, "provider", None) == provider_name
                for entry in loaded
            )
            if not has_provider_model and not getattr(orchestrator_obj, "active_model", None):
                return format_no_model_loaded_message()
        except Exception as exc:
            logger.debug("Pre-flight VRAM check skipped on transient error: %s", exc)

    return None
