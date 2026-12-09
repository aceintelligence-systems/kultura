"""
RAG Knowledge Base Router
- /api/rag/status: Embeddings & Docling sidecar status
- /api/rag/documents: List & async upload per-user knowledge documents (SHA-256 dedupe + BackgroundTasks)
- /api/rag/documents/{doc_id}/status: Real-time ingestion status polling (queued->parsing->chunking->embedding->ready|failed)
- /api/rag/documents/{doc_id}: Atomic delete of DB chunks, doc row, and disk folder (403 cross-user)
- /api/rag/search & /api/rag/query: Hybrid dense+BM25 retrieval strictly filtered by user_id
"""

import time
from typing import Optional
import uuid
from fastapi import APIRouter, BackgroundTasks, Depends, File, HTTPException, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from database import get_db
from models import KnowledgeDocumentModel, UserModel
from services.auth import get_current_user
from services.rag_service import rag_service
from services.rag_validation import sanitize_filename, save_tenant_doc_bytes, validate_rag_upload
from services.rag_worker import process_document_background

router = APIRouter(prefix="/api/rag", tags=["rag"])


class RagQueryRequest(BaseModel):
    query: str = Field(..., min_length=1, max_length=2000)
    top_k: int = Field(4, ge=1, le=20)
    document_id: Optional[str] = None
    min_score: float = Field(0.08, ge=0.0, le=1.0)


def _serialize_doc(d: KnowledgeDocumentModel) -> dict:
    return {
        "id": d.id,
        "filename": d.filename,
        "content_type": d.content_type,
        "content_sha256": d.content_sha256,
        "status": d.status,
        "error_message": d.error_message,
        "char_count": d.char_count,
        "chunk_count": d.chunk_count,
        "parser_used": d.parser_used,
        "created_at": d.created_at.isoformat() if d.created_at else None,
        "status_url": f"/api/rag/documents/{d.id}/status",
    }


@router.get("/status")
async def get_rag_status(current_user: UserModel = Depends(get_current_user)):
    return await rag_service.get_status()


@router.get("/documents")
async def list_rag_documents(
    current_user: UserModel = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    docs = await rag_service.list_documents(db, current_user.id)
    return {"documents": [_serialize_doc(d) for d in docs]}


@router.post("/documents")
async def upload_rag_document(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    current_user: UserModel = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Validate magic bytes & SHA-256, persist raw file, enqueue background worker cleanly."""
    raw = await file.read()
    filename = sanitize_filename(file.filename or "document.txt")
    try:
        _, sha256_hex = validate_rag_upload(filename, file.content_type, raw)
    except OverflowError as e:
        raise HTTPException(status_code=413, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    dup_stmt = select(KnowledgeDocumentModel).where(
        KnowledgeDocumentModel.user_id == current_user.id,
        KnowledgeDocumentModel.content_sha256 == sha256_hex,
        KnowledgeDocumentModel.session_id.is_(None),
        KnowledgeDocumentModel.status != "failed",
    )
    existing = (await db.execute(dup_stmt)).scalar_one_or_none()
    if existing:
        raise HTTPException(
            status_code=409,
            detail=f"Duplicate document: '{existing.filename}' with identical content is already indexed.",
        )

    doc_id = f"doc_{uuid.uuid4().hex[:12]}"
    raw_path = save_tenant_doc_bytes(current_user.id, doc_id, filename, raw)
    doc = KnowledgeDocumentModel(
        id=doc_id,
        user_id=current_user.id,
        session_id=None,
        filename=filename,
        content_type=file.content_type or "text/plain",
        content_sha256=sha256_hex,
        status="queued",
        file_path=raw_path,
        char_count=0,
        chunk_count=0,
        parser_used="queued",
    )
    db.add(doc)
    await db.commit()
    await db.refresh(doc)

    background_tasks.add_task(process_document_background, doc_id, current_user.id, filename, raw, None)
    return _serialize_doc(doc)


@router.get("/documents/{doc_id}/status")
async def get_rag_document_status(
    doc_id: str,
    current_user: UserModel = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    doc = await db.get(KnowledgeDocumentModel, doc_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")
    if doc.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Access denied to document.")
    return _serialize_doc(doc)


@router.delete("/documents/{doc_id}")
async def delete_rag_document(
    doc_id: str,
    current_user: UserModel = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    try:
        deleted = await rag_service.delete_document(db, doc_id, current_user.id)
    except PermissionError as e:
        raise HTTPException(status_code=403, detail=str(e))
    if not deleted:
        raise HTTPException(status_code=404, detail="Document not found.")
    return {"status": "deleted", "id": doc_id}


@router.post("/search")
@router.post("/query")
async def search_rag_knowledge_base(
    req: RagQueryRequest,
    current_user: UserModel = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Retrieve top-k hybrid-ranked chunks strictly isolated to authenticated user."""
    t0 = time.perf_counter()
    results = await rag_service.query_documents(
        db=db,
        user_id=current_user.id,
        query=req.query,
        top_k=req.top_k,
        document_id=req.document_id,
        min_score=req.min_score,
    )
    latency_ms = round((time.perf_counter() - t0) * 1000.0, 2)
    return {"query": req.query, "latency_ms": latency_ms, "matches": results}
