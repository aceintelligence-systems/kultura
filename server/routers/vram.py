"""
Kultura Explicit VRAM Control Router
Provides GET /api/vram/status and explicit POST /api/vram/eject (gated by models:load RBAC).
"""

from fastapi import APIRouter, Depends, HTTPException
from models import UserModel
from schemas.provider_schemas import VramStatus
from services.auth import get_current_user
from services.orchestrator import orchestrator
from services.permissions import PERMISSION_MODELS_LOAD, has_permission

router = APIRouter(prefix="/api/vram", tags=["vram"])


@router.get("/status", response_model=VramStatus)
async def vram_status(current_user: UserModel = Depends(get_current_user)):
    return await orchestrator.get_vram_status()


@router.post("/eject")
async def eject_vram(current_user: UserModel = Depends(get_current_user)):
    """Explicitly evicts all resident models from GPU VRAM."""
    if not has_permission(current_user, PERMISSION_MODELS_LOAD):
        raise HTTPException(
            status_code=403,
            detail=f"Forbidden: Missing permission '{PERMISSION_MODELS_LOAD}'.",
        )
    await orchestrator.unload_all()
    return {
        "status": "ok",
        "message": "All models explicitly evicted from VRAM",
        "vram": await orchestrator.get_vram_status(),
    }
