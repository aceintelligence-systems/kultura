"""
Unified Sidecar Health Router
Provides GET /api/sidecars/health powered by concurrent 2s probes across Embeddings, Whisper, Kokoro, and MCP.
"""

from fastapi import APIRouter, Depends
from models import UserModel
from services.auth import get_current_user
from services.sidecar_health import collect_sidecar_health

router = APIRouter(prefix="/api/sidecars", tags=["sidecars"])


@router.get("/health")
async def get_all_sidecars_health(current_user: UserModel = Depends(get_current_user)):
    return await collect_sidecar_health()
