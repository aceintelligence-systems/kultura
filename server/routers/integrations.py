"""
Kultura Developer Integrations Router
Exposes GET /api/integrations/coding-agents dynamically driven by live models & request host.
"""

from typing import Optional
from fastapi import APIRouter, Depends, Query, Request

from models import UserModel
from services.auth import get_current_user
from services.integration_templates import build_coding_agents_manifest

router = APIRouter(prefix="/api/integrations", tags=["integrations"])


@router.get("/coding-agents")
async def get_coding_agents_manifest(
    request: Request,
    api_key_preview: Optional[str] = Query(None, max_length=128),
    current_user: UserModel = Depends(get_current_user),
):
    return await build_coding_agents_manifest(
        request_base_url=str(request.base_url),
        api_key_preview=api_key_preview,
    )
