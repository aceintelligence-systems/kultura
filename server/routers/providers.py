import json
import logging
from typing import List, Optional
from fastapi import APIRouter, HTTPException, Depends
from fastapi.responses import StreamingResponse
from models import UserModel
from schemas.provider_schemas import ProviderStatus, ModelInfo, LoadModelRequest, VramStatus
from services.auth import get_current_user, require_admin
from services.orchestrator import orchestrator
from services.providers import get_provider
from services.model_state import model_state_tracker

logger = logging.getLogger("kultura.routers.providers")
router = APIRouter(prefix="/api/providers", tags=["providers"])


@router.get("", response_model=List[ProviderStatus])
async def list_providers(current_user: UserModel = Depends(get_current_user)):
    """Returns status of all 5 providers, active containers, and current loaded models."""
    return await orchestrator.get_providers_status()


@router.get("/vram", response_model=VramStatus)
async def get_vram_status(current_user: UserModel = Depends(get_current_user)):
    """Returns current GPU VRAM utilization and active engine/model."""
    return await orchestrator.get_vram_status()


@router.get("/health")
async def check_all_providers_health(current_user: UserModel = Depends(get_current_user)):
    """
    Comprehensive Provider Health Check:
    Checks live reachability of all 5 providers, active containers, and GPU VRAM status.
    """
    providers_status = await orchestrator.get_providers_status()
    vram_status = await orchestrator.get_vram_status()

    online_count = sum(1 for p in providers_status if p.status == "running")
    total_count = len(providers_status)

    return {
        "status": "healthy" if online_count > 0 else "degraded",
        "online_count": online_count,
        "total_count": total_count,
        "vram": vram_status,
        "providers": providers_status,
    }


@router.get("/{provider_name}/models", response_model=List[ModelInfo])
async def list_provider_models(
    provider_name: str,
    current_user: UserModel = Depends(get_current_user),
):
    """
    Returns available models for the specified provider enriched with ModelCapabilities.
    For single-model engines (llama.cpp, koboldcpp), scans /models/*.gguf even if stopped.
    """
    from core.model_capabilities import enrich_model_info

    try:
        p = get_provider(provider_name)
        models = await p.list_models()
        return [enrich_model_info(m) for m in models]
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        logger.error(f"Error listing models for {provider_name}: {e}")
        return []


@router.get("/{provider_name}/model-health")
async def provider_model_health(
    provider_name: str,
    model: Optional[str] = None,
    run_smoke: bool = True,
    smoke_timeout_s: float = 8.0,
    current_user: UserModel = Depends(get_current_user),
):
    """Run the 5-point health probe for a provider (and optional model)."""
    from services.model_health import probe_model_health

    try:
        get_provider(provider_name)
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    target_model = model or (
        orchestrator.active_model if orchestrator.active_provider == provider_name else None
    )
    return await probe_model_health(
        provider_name,
        target_model,
        run_smoke=run_smoke,
        smoke_timeout_s=max(1.0, min(float(smoke_timeout_s), 60.0)),
    )


@router.get("/{provider_name}/models/{model_name}/health")
async def provider_specific_model_health(
    provider_name: str,
    model_name: str,
    run_smoke: bool = True,
    current_user: UserModel = Depends(get_current_user),
):
    """Run the 5-point health probe for a specific provider/model."""
    from services.model_health import probe_model_health

    try:
        get_provider(provider_name)
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    return await probe_model_health(provider_name, model_name, run_smoke=run_smoke)


@router.post("/unload")
async def unload_all_models(current_user: UserModel = Depends(get_current_user)):
    """Explicit Eject / Unload VRAM: evicts all active models and stops GPU single-model containers."""
    from services.permissions import PERMISSION_MODELS_LOAD, has_permission

    if not has_permission(current_user, PERMISSION_MODELS_LOAD):
        raise HTTPException(status_code=403, detail=f"Forbidden: Missing permission '{PERMISSION_MODELS_LOAD}'.")
    await orchestrator.unload_all()
    return {"status": "ok", "message": "All models evicted from VRAM", "vram": await orchestrator.get_vram_status()}


@router.post("/{provider_name}/unload")
async def unload_provider(provider_name: str, current_user: UserModel = Depends(get_current_user)):
    """Unload a specific provider or model."""
    from services.permissions import PERMISSION_MODELS_LOAD, has_permission

    if not has_permission(current_user, PERMISSION_MODELS_LOAD):
        raise HTTPException(status_code=403, detail=f"Forbidden: Missing permission '{PERMISSION_MODELS_LOAD}'.")
    try:
        p = get_provider(provider_name)
        await p.unload()
        from services.vram_manager import vram_manager
        vram_manager.mark_unloaded(provider_name)
        model_state_tracker.evict_provider(provider_name, f"Provider '{provider_name}' unloaded")
        if orchestrator.active_provider == provider_name:
            orchestrator.active_provider = None
            orchestrator.active_model = None
        return {"status": "ok", "message": f"{provider_name} unloaded", "vram": await orchestrator.get_vram_status()}
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))


@router.post("/{provider_name}/load")
async def load_model(
    provider_name: str,
    request: LoadModelRequest,
    current_user: UserModel = Depends(get_current_user),
):
    """Stream smart co-residency model loading steps into VRAM via SSE."""
    from services.permissions import PERMISSION_MODELS_LOAD, has_permission

    if not has_permission(current_user, PERMISSION_MODELS_LOAD):
        raise HTTPException(status_code=403, detail=f"Forbidden: Missing permission '{PERMISSION_MODELS_LOAD}'.")
    try:
        get_provider(provider_name)
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))

    async def event_generator():
        try:
            async for progress in orchestrator.load_model(provider_name, request.model, request.mmproj):
                yield f"event: status\ndata: {json.dumps(progress)}\n\n"
        except Exception as e:
            logger.error(f"Error during model load: {e}")
            yield f"event: error\ndata: {json.dumps({'message': str(e)})}\n\n"

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "Connection": "keep-alive", "X-Accel-Buffering": "no"},
    )


@router.post("/{provider_id}/start")
async def start_provider(provider_id: str, current_user: UserModel = Depends(get_current_user)):
    """Start a docker_managed provider engine (providers:manage) or probe external_bridge (models:load)."""
    from core.registry import PROVIDER_REGISTRY
    from services.permissions import PERMISSION_MODELS_LOAD, PERMISSION_PROVIDERS_MANAGE, has_permission
    from services.provider_manager import provider_manager

    if provider_id not in PROVIDER_REGISTRY:
        raise HTTPException(status_code=404, detail=f"Unknown provider: {provider_id}")
    req_perm = (
        PERMISSION_PROVIDERS_MANAGE
        if PROVIDER_REGISTRY[provider_id].kind == "docker"
        else PERMISSION_MODELS_LOAD
    )
    if not has_permission(current_user, req_perm):
        raise HTTPException(status_code=403, detail=f"Forbidden: Missing permission '{req_perm}'.")
    return await provider_manager.start_provider(provider_id)


@router.post("/{provider_id}/stop")
async def stop_provider(provider_id: str, current_user: UserModel = Depends(get_current_user)):
    """Stop a single docker_managed container (providers:manage) or disconnect an external_bridge (models:load)."""
    from core.registry import PROVIDER_REGISTRY
    from services.permissions import PERMISSION_MODELS_LOAD, PERMISSION_PROVIDERS_MANAGE, has_permission
    from services.provider_manager import provider_manager

    if provider_id not in PROVIDER_REGISTRY:
        raise HTTPException(status_code=404, detail=f"Unknown provider: {provider_id}")
    req_perm = (
        PERMISSION_PROVIDERS_MANAGE
        if PROVIDER_REGISTRY[provider_id].kind == "docker"
        else PERMISSION_MODELS_LOAD
    )
    if not has_permission(current_user, req_perm):
        raise HTTPException(status_code=403, detail=f"Forbidden: Missing permission '{req_perm}'.")
    return await provider_manager.stop_provider(provider_id)


@router.get("/{provider_id}/status/stream")
async def stream_provider_status(provider_id: str, current_user: UserModel = Depends(get_current_user)):
    """Stream real-time provider boot/health stages as SSE JSON frames."""
    from core.registry import PROVIDER_REGISTRY
    from services.provider_manager import provider_manager

    if provider_id not in PROVIDER_REGISTRY:
        raise HTTPException(status_code=404, detail=f"Unknown provider: {provider_id}")

    async def sse():
        async for evt in provider_manager.stream_status(provider_id):
            yield f"data: {json.dumps(evt)}\n\n"

    return StreamingResponse(
        sse(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "Connection": "keep-alive", "X-Accel-Buffering": "no"},
    )
