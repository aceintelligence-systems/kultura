"""
Kultura Async RAG Background Ingestion Worker
Processes queued documents asynchronously under a bounded semaphore through explicit states:
queued -> parsing -> chunking -> embedding -> ready | failed,
with atomic vector cleanup on failure.
"""

import asyncio
import logging
from typing import Optional
import uuid
from sqlalchemy import delete

from database import async_session_factory
from models import KnowledgeChunkModel, KnowledgeDocumentModel
from services.rag_validation import chunk_structured_pages

logger = logging.getLogger("kultura.rag.worker")

_INGEST_SEMAPHORE = asyncio.Semaphore(2)


async def _set_doc_status(
    doc_id: str,
    status: str,
    *,
    error_message: Optional[str] = None,
    parser_used: Optional[str] = None,
    char_count: Optional[int] = None,
    chunk_count: Optional[int] = None,
) -> None:
    async with async_session_factory() as db:
        doc = await db.get(KnowledgeDocumentModel, doc_id)
        if not doc:
            return
        doc.status = status
        if error_message is not None:
            doc.error_message = error_message[:1000]
        if parser_used is not None:
            doc.parser_used = parser_used
        if char_count is not None:
            doc.char_count = char_count
        if chunk_count is not None:
            doc.chunk_count = chunk_count
        await db.commit()


async def process_document_background(
    doc_id: str,
    user_id: str,
    filename: str,
    file_bytes: bytes,
    session_id: Optional[str] = None,
) -> None:
    """Offload heavy Docling/PDF parsing, structured chunking, and batched TEI embeddings."""
    from services.rag_service import rag_service

    async with _INGEST_SEMAPHORE:
        try:
            await _set_doc_status(doc_id, "parsing", error_message=None)
            pages, parser_used = await rag_service.parse_document_pages(file_bytes, filename)

            await _set_doc_status(doc_id, "chunking", parser_used=parser_used)
            chunks_meta = chunk_structured_pages(pages, target_chars=2048, overlap_chars=256)
            if not chunks_meta:
                raise ValueError("Document contained no extractable text.")

            total_chars = sum(len(p.text) for p in pages)
            await _set_doc_status(doc_id, "embedding", char_count=total_chars)

            vectors, emb_model = await rag_service.embed_texts([c["content"] for c in chunks_meta])
            if len(vectors) != len(chunks_meta):
                raise RuntimeError("Embedding output count mismatch; rolling back ingestion.")

            async with async_session_factory() as db:
                await db.execute(delete(KnowledgeChunkModel).where(KnowledgeChunkModel.document_id == doc_id))
                for item, vec in zip(chunks_meta, vectors):
                    db.add(
                        KnowledgeChunkModel(
                            id=f"chk_{uuid.uuid4().hex[:12]}",
                            document_id=doc_id,
                            user_id=user_id,
                            session_id=session_id,
                            chunk_index=item["chunk_index"],
                            page_number=item.get("page_number"),
                            section_heading=item.get("section_heading"),
                            content=item["content"],
                            embedding=vec,
                            embedding_model=emb_model,
                        )
                    )
                doc = await db.get(KnowledgeDocumentModel, doc_id)
                if doc:
                    doc.status = "ready"
                    doc.error_message = None
                    doc.char_count = total_chars
                    doc.chunk_count = len(chunks_meta)
                    doc.parser_used = parser_used
                await db.commit()
        except Exception as exc:
            logger.warning(f"Background RAG ingestion failed for {doc_id}: {exc}")
            try:
                async with async_session_factory() as db:
                    await db.execute(delete(KnowledgeChunkModel).where(KnowledgeChunkModel.document_id == doc_id))
                    doc = await db.get(KnowledgeDocumentModel, doc_id)
                    if doc:
                        doc.status = "failed"
                        doc.error_message = str(exc)[:1000]
                        doc.chunk_count = 0
                    await db.commit()
            except Exception as rollback_err:
                logger.error(f"Rollback error for {doc_id}: {rollback_err}")
