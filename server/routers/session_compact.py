"""
Kultura Session Compaction Route
Handles RBAC-enforced conversation compaction requests to reclaim local context window space.
"""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from database import get_db
from models import SessionModel, UserModel
from schemas.chat_schemas import CompactSessionRequest, CompactSessionResponse
from services.auth import get_current_user
from services.permissions import PERMISSION_SESSIONS_MANAGE, has_permission
from services.session_compactor import compact_session_messages

router = APIRouter(prefix="/api", tags=["sessions"])


@router.post("/sessions/{session_id}/compact", response_model=CompactSessionResponse)
async def compact_session(
    session_id: str,
    payload: CompactSessionRequest,
    db: AsyncSession = Depends(get_db),
    current_user: UserModel = Depends(get_current_user),
):
    """Condenses earlier turns in an owned chat session into a compact context checkpoint."""
    if not has_permission(current_user, PERMISSION_SESSIONS_MANAGE):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Forbidden: Missing permission '{PERMISSION_SESSIONS_MANAGE}'.",
        )

    session_obj = await db.get(SessionModel, session_id)
    if not session_obj:
        raise HTTPException(status_code=404, detail="Session not found")

    if session_obj.user_id != current_user.id and current_user.role != "admin":
        raise HTTPException(status_code=403, detail="Access denied to this session")

    try:
        return await compact_session_messages(
            db=db,
            session_obj=session_obj,
            provider_override=payload.provider,
            model_override=payload.model,
            keep_recent=payload.keep_recent,
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
