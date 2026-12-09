"""
Kultura User Prompt Edit & Branch Truncation Route
Allows session owners to edit an earlier user prompt, truncate downstream turns,
and return clean canonical history for immediate SSE regeneration.
"""

import json
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from database import get_db
from models import MessageModel, SessionModel, UserModel
from schemas.chat_schemas import AttachmentInput, MessageResponse
from services.auth import get_current_user
from services.image_processor import MAX_IMAGES_PER_MESSAGE, get_image_storage_root, SAFE_IMAGE_ID_RE
from services.message_serializer import serialize_message
from services.permissions import PERMISSION_SESSIONS_MANAGE, has_permission

router = APIRouter(prefix="/api", tags=["sessions"])


class EditPromptRequest(BaseModel):
    content: Optional[str] = None
    text: Optional[str] = None
    attachments: Optional[List[AttachmentInput]] = None
    attachment_ids: Optional[List[str]] = None


def _resolve_attachment_ids(
    user_id: str,
    existing_json: Optional[str],
    attachment_ids: List[str],
) -> List[Dict[str, Any]]:
    existing_map: Dict[str, Dict[str, Any]] = {}
    if existing_json:
        try:
            for item in json.loads(existing_json):
                if isinstance(item, dict) and item.get("id"):
                    existing_map[str(item["id"])] = item
                if isinstance(item, dict) and item.get("image_id"):
                    existing_map[str(item["image_id"])] = item
        except Exception:
            pass

    resolved: List[Dict[str, Any]] = []
    root = get_image_storage_root() / str(user_id) / "images"
    for att_id in attachment_ids:
        if att_id in existing_map:
            resolved.append(existing_map[att_id])
            continue
        if SAFE_IMAGE_ID_RE.match(att_id):
            meta_file: Path = root / att_id / "meta.json"
            if meta_file.exists():
                try:
                    meta = json.loads(meta_file.read_text())
                    if str(meta.get("owner_id")) == str(user_id):
                        resolved.append({
                            "id": att_id,
                            "image_id": att_id,
                            "name": meta.get("filename", f"{att_id}.jpg"),
                            "size": meta.get("size_bytes", 0),
                            "type": "image/jpeg",
                            "image_url": f"/api/files/images/{att_id}?variant=display",
                            "width": meta.get("width"),
                            "height": meta.get("height"),
                            "estimated_vision_tokens": meta.get("estimated_vision_tokens"),
                        })
                except Exception:
                    pass
    return resolved


def _serialize_attachment_input(a: AttachmentInput) -> Dict[str, Any]:
    data_val = a.data if (a.data and len(a.data) < 200000) else None
    return {
        "id": a.id,
        "image_id": a.image_id or (a.id if a.type.startswith("image/") else None),
        "name": a.name,
        "size": a.size,
        "type": a.type,
        "image_url": a.image_url,
        "width": a.width,
        "height": a.height,
        "estimated_vision_tokens": a.estimated_vision_tokens,
        "data": data_val,
    }


async def _execute_user_prompt_edit(
    session_id: str,
    message_id: str,
    payload: EditPromptRequest,
    db: AsyncSession,
    current_user: UserModel,
) -> List[MessageResponse]:
    if not has_permission(current_user, PERMISSION_SESSIONS_MANAGE):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Forbidden: Missing permission '{PERMISSION_SESSIONS_MANAGE}'.",
        )

    new_text = (payload.content if payload.content is not None else payload.text) or ""
    if not new_text.strip() and not (payload.attachments or payload.attachment_ids):
        raise HTTPException(status_code=422, detail="Prompt text or attachment is required.")

    sess = await db.get(SessionModel, session_id)
    if not sess:
        raise HTTPException(status_code=404, detail="Session not found.")
    if sess.user_id != current_user.id and current_user.role != "admin":
        raise HTTPException(status_code=403, detail="Access denied to this session.")

    target = await db.get(MessageModel, message_id)
    if not target or target.session_id != session_id:
        raise HTTPException(status_code=404, detail="Message not found in session.")
    if target.role != "user":
        raise HTTPException(status_code=400, detail="Only user prompts can be edited and branched.")

    next_attachments: Optional[List[Dict[str, Any]]] = None
    if payload.attachments is not None:
        next_attachments = [_serialize_attachment_input(a) for a in payload.attachments]
    elif payload.attachment_ids is not None:
        next_attachments = _resolve_attachment_ids(
            current_user.id, target.attachments_json, payload.attachment_ids
        )

    if next_attachments is not None:
        img_count = sum(
            1 for a in next_attachments
            if str(a.get("type", "")).startswith("image/") or a.get("image_id")
        )
        if img_count > MAX_IMAGES_PER_MESSAGE:
            raise HTTPException(
                status_code=400,
                detail=f"Maximum {MAX_IMAGES_PER_MESSAGE} images per message allowed.",
            )
        target.attachments_json = json.dumps(next_attachments) if next_attachments else None

    await db.execute(
        delete(MessageModel).where(
            MessageModel.session_id == session_id,
            MessageModel.created_at > target.created_at,
        )
    )
    target.content = new_text.strip()
    sess.updated_at = datetime.utcnow()
    await db.commit()

    stmt = (
        select(MessageModel)
        .options(selectinload(MessageModel.metrics))
        .where(MessageModel.session_id == session_id)
        .order_by(MessageModel.created_at)
    )
    rows = (await db.execute(stmt)).scalars().all()
    return [serialize_message(m) for m in rows]


@router.post("/sessions/{session_id}/messages/{message_id}/edit", response_model=List[MessageResponse])
async def edit_user_prompt_and_truncate(
    session_id: str,
    message_id: str,
    payload: EditPromptRequest,
    db: AsyncSession = Depends(get_db),
    current_user: UserModel = Depends(get_current_user),
):
    return await _execute_user_prompt_edit(session_id, message_id, payload, db, current_user)


@router.patch("/threads/{thread_id}/messages/{message_id}", response_model=List[MessageResponse])
async def patch_thread_message_and_branch(
    thread_id: str,
    message_id: str,
    payload: EditPromptRequest,
    db: AsyncSession = Depends(get_db),
    current_user: UserModel = Depends(get_current_user),
):
    return await _execute_user_prompt_edit(thread_id, message_id, payload, db, current_user)
