"""
Kultura File Upload & Ingestion Router
Handles POST /api/files/upload, GET /api/files, and DELETE /api/files/{file_id}
with strict MIME validation, disk storage, RBAC checks, and RAG chunk indexing.
"""

from typing import Optional
import uuid
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from fastapi.responses import Response
from sqlalchemy.ext.asyncio import AsyncSession

from database import get_db
from models import SessionModel, UserModel
from services.auth import get_current_user
from services.file_parser import save_raw_upload, validate_uploaded_file
from services.image_processor import load_stored_image_bytes, process_and_store_image
from services.permissions import PERMISSION_CHAT_CREATE, has_permission
from services.rag_service import rag_service

router = APIRouter(prefix="/api/files", tags=["files"])
MAX_UPLOAD_BYTES = 25 * 1024 * 1024


@router.post("/upload/image")
async def upload_and_process_image(
    file: UploadFile = File(...),
    current_user: UserModel = Depends(get_current_user),
):
    if not has_permission(current_user, PERMISSION_CHAT_CREATE):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Forbidden: Missing permission '{PERMISSION_CHAT_CREATE}'.",
        )
    raw_bytes = await file.read()
    filename = file.filename or "image.png"
    content_type = file.content_type or "application/octet-stream"
    return process_and_store_image(
        raw_bytes=raw_bytes,
        filename=filename,
        content_type=content_type,
        user_id=current_user.id,
    )


@router.get("/images/{image_id}")
async def get_uploaded_image(
    image_id: str,
    variant: str = Query("display", pattern="^(display|inference)$"),
    download: bool = Query(False),
    current_user: UserModel = Depends(get_current_user),
):
    raw_bytes, mime_type, filename = load_stored_image_bytes(
        user_id=current_user.id,
        image_id=image_id,
        variant=variant,
    )
    disposition = "attachment" if download else "inline"
    return Response(
        content=raw_bytes,
        media_type=mime_type,
        headers={
            "Cache-Control": "private, max-age=86400",
            "Content-Disposition": f'{disposition}; filename="{filename}"',
        },
    )


@router.post("/upload")
async def upload_and_index_file(
    file: UploadFile = File(...),
    session_id: Optional[str] = Form(None),
    db: AsyncSession = Depends(get_db),
    current_user: UserModel = Depends(get_current_user),
):
    if not has_permission(current_user, PERMISSION_CHAT_CREATE):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Forbidden: Missing chat:create permission.")

    if session_id:
        sess = await db.get(SessionModel, session_id)
        if not sess:
            raise HTTPException(status_code=404, detail="Target session not found.")
        if sess.user_id != current_user.id and current_user.role != "admin":
            raise HTTPException(status_code=403, detail="Access denied to target session.")

    filename = file.filename or "document.txt"
    try:
        validate_uploaded_file(filename, file.content_type)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    raw = await file.read()
    if not raw:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if len(raw) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="File exceeds 25 MB limit.")

    file_id = f"file_{uuid.uuid4().hex[:12]}"
    raw_path = save_raw_upload(current_user.id, file_id, filename, raw)

    try:
        doc = await rag_service.ingest_document(
            db=db,
            user_id=current_user.id,
            filename=filename,
            content_type=file.content_type or "text/plain",
            file_bytes=raw,
            session_id=session_id,
            file_path=raw_path,
            doc_id=file_id,
        )
        return {
            "file_id": doc.id,
            "id": doc.id,
            "user_id": doc.user_id,
            "session_id": doc.session_id,
            "filename": doc.filename,
            "status": doc.status,
            "char_count": doc.char_count,
            "chunk_count": doc.chunk_count,
            "parser_used": doc.parser_used,
            "created_at": doc.created_at.isoformat() if doc.created_at else None,
        }
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except RuntimeError as e:
        raise HTTPException(status_code=415, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"File ingestion failed: {e}")


@router.get("")
async def list_uploaded_files(
    session_id: Optional[str] = Query(None),
    db: AsyncSession = Depends(get_db),
    current_user: UserModel = Depends(get_current_user),
):
    docs = await rag_service.list_documents(db, current_user.id, session_id=session_id)
    return {
        "files": [
            {
                "file_id": d.id,
                "user_id": d.user_id,
                "session_id": d.session_id,
                "filename": d.filename,
                "status": d.status,
                "char_count": d.char_count,
                "chunk_count": d.chunk_count,
                "parser_used": d.parser_used,
                "created_at": d.created_at.isoformat() if d.created_at else None,
            }
            for d in docs
        ]
    }


@router.delete("/{file_id}")
async def delete_uploaded_file(
    file_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: UserModel = Depends(get_current_user),
):
    try:
        deleted = await rag_service.delete_document(db, file_id, current_user.id)
    except PermissionError as e:
        raise HTTPException(status_code=403, detail=str(e))
    if not deleted:
        raise HTTPException(status_code=404, detail="File not found.")
    return {"status": "deleted", "file_id": file_id}
