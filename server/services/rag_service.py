"""
RAG Knowledge Base Service
Integrates Docling + batched HF TEI Embeddings (with backoff retries) + PostgreSQL storage,
strict DB-level multi-tenant isolation, hybrid dense+keyword RRF search, and atomic cleanup.
"""

import asyncio
import hashlib
import logging
import math
import re
import time
import uuid
from typing import Optional
import httpx
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from config import settings
from models import KnowledgeChunkModel, KnowledgeDocumentModel
from services.file_parser import PageText
from services.rag_validation import chunk_structured_pages, delete_tenant_doc_storage

logger = logging.getLogger("kultura.rag")
EMBED_BATCH_SIZE = 32
EMBED_RETRY_DELAYS = (0.4, 0.8, 1.6)


async def _resolve_endpoint(primary: str, fallback: str, health_path: str = "/health") -> Optional[str]:
    async with httpx.AsyncClient(timeout=2.0) as client:
        for base in (primary, fallback):
            try:
                res = await client.get(f"{base.rstrip('/')}{health_path}")
                if res.status_code < 500:
                    return base.rstrip("/")
            except Exception:
                continue
    return None


def chunk_text(text: str, chunk_size: int = 800, overlap: int = 120) -> list[str]:
    cleaned = " ".join(text.split())
    if not cleaned:
        return []
    if len(cleaned) <= chunk_size:
        return [cleaned]
    chunks, start, step = [], 0, max(1, chunk_size - overlap)
    while start < len(cleaned):
        end = min(len(cleaned), start + chunk_size)
        chunks.append(cleaned[start:end].strip())
        if end >= len(cleaned):
            break
        start += step
    return chunks


def _local_fallback_embedding(text: str, dim: int = 128) -> list[float]:
    vec = [0.0] * dim
    tokens = re.findall(r"[a-z0-9_]+", text.lower())
    if not tokens:
        return vec
    for tok in tokens:
        digest = hashlib.blake2b(tok.encode("utf-8"), digest_size=8).digest()
        idx = int.from_bytes(digest[:4], "big") % dim
        vec[idx] += 1.0 if (digest[4] & 1) == 0 else -1.0
    norm = math.sqrt(sum(v * v for v in vec)) or 1.0
    return [round(v / norm, 6) for v in vec]


def cosine_similarity(a: list[float], b: list[float]) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    dot = sum(x * y for x, y in zip(a, b))
    na, nb = math.sqrt(sum(x * x for x in a)), math.sqrt(sum(y * y for y in b))
    return (dot / (na * nb)) if (na > 0.0 and nb > 0.0) else 0.0


_RAG_STOPWORDS = {
    "a", "an", "and", "are", "as", "at", "be", "by", "can", "do", "does", "for", "from",
    "how", "i", "in", "is", "it", "me", "my", "of", "on", "or", "tell", "that", "the",
    "this", "to", "what", "when", "where", "which", "who", "why", "with", "you", "your",
}


def _bm25_keyword_score(query_tokens: set[str], content: str) -> float:
    if not query_tokens or not content:
        return 0.0
    doc_tokens = re.findall(r"[a-z0-9_]+", content.lower())
    if not doc_tokens:
        return 0.0
    tf_counts: dict[str, int] = {}
    for t in doc_tokens:
        if t in query_tokens:
            tf_counts[t] = tf_counts.get(t, 0) + 1
    if not tf_counts:
        return 0.0
    k1, b = 1.2, 0.75
    dl_ratio = len(doc_tokens) / 220.0
    score = 0.0
    for term, tf in tf_counts.items():
        score += (tf * (k1 + 1.0)) / (tf + k1 * (1.0 - b + b * dl_ratio))
    return min(1.0, score / max(1.0, len(query_tokens) * 1.4))


class RagService:
    async def get_status(self) -> dict:
        emb_url, doc_url = await asyncio.gather(
            _resolve_endpoint(settings.EMBEDDINGS_BASE_URL, settings.LOCAL_EMBEDDINGS_URL, "/health"),
            _resolve_endpoint(settings.DOCLING_BASE_URL, settings.LOCAL_DOCLING_URL, "/health"),
        )
        return {
            "embeddings": {"provider": "tei-embeddings", "available": emb_url is not None, "endpoint": emb_url, "fallback_active": emb_url is None},
            "parser": {"provider": "docling", "available": doc_url is not None, "endpoint": doc_url, "native_text_supported": True},
        }

    async def parse_document_pages(self, file_bytes: bytes, filename: str) -> tuple[list[PageText], str]:
        from pathlib import Path
        from services.file_parser import extract_pages_standalone

        ext = Path(filename or "").suffix.lower() or ".txt"
        if ext in (".pdf", ".docx"):
            docling_url = await _resolve_endpoint(settings.DOCLING_BASE_URL, settings.LOCAL_DOCLING_URL, "/health")
            if docling_url:
                try:
                    async with httpx.AsyncClient(timeout=120.0) as client:
                        res = await client.post(f"{docling_url}/v1alpha/convert/file", files={"files": (filename, file_bytes, "application/octet-stream")})
                        if res.status_code == 200:
                            data = res.json()
                            md = data.get("document", {}).get("md_content") or data.get("text") or ""
                            if md.strip():
                                return [PageText(page_number=1, text=md)], "docling"
                except Exception as e:
                    logger.warning(f"Docling parse fallback for {filename}: {e}")
        return extract_pages_standalone(file_bytes, ext if ext in (".pdf", ".json", ".docx") else ".txt")

    async def _embed_batch_with_retry(self, client: httpx.AsyncClient, emb_url: str, batch: list[str]) -> list[list[float]]:
        last_exc: Optional[Exception] = None
        for attempt, delay in enumerate(EMBED_RETRY_DELAYS, start=1):
            try:
                res = await client.post(f"{emb_url}/v1/embeddings", json={"input": batch, "model": "BAAI/bge-small-en-v1.5"})
                if res.status_code == 200:
                    items = res.json().get("data", [])
                    if len(items) == len(batch):
                        return [item["embedding"] for item in sorted(items, key=lambda x: x.get("index", 0))]
                last_exc = RuntimeError(f"TEI HTTP {res.status_code}")
            except Exception as exc:
                last_exc = exc
            if attempt < len(EMBED_RETRY_DELAYS):
                await asyncio.sleep(delay)
        raise RuntimeError(f"HF TEI embeddings failed after retries: {last_exc}")

    async def embed_texts(self, texts: list[str]) -> tuple[list[list[float]], str]:
        if not texts:
            return [], "kultura-local-bow-128"
        emb_url = await _resolve_endpoint(settings.EMBEDDINGS_BASE_URL, settings.LOCAL_EMBEDDINGS_URL, "/health")
        if emb_url:
            vectors: list[list[float]] = []
            async with httpx.AsyncClient(timeout=30.0) as client:
                for start in range(0, len(texts), EMBED_BATCH_SIZE):
                    batch = texts[start : start + EMBED_BATCH_SIZE]
                    vectors.extend(await self._embed_batch_with_retry(client, emb_url, batch))
            return vectors, "BAAI/bge-small-en-v1.5"
        return [_local_fallback_embedding(t) for t in texts], "kultura-local-bow-128"

    async def ingest_document(
        self, db: AsyncSession, user_id: str, filename: str, content_type: str, file_bytes: bytes,
        session_id: Optional[str] = None, file_path: Optional[str] = None, doc_id: Optional[str] = None, content_sha256: Optional[str] = None,
    ) -> KnowledgeDocumentModel:
        target_id = doc_id or f"doc_{uuid.uuid4().hex[:12]}"
        pages, parser_used = await self.parse_document_pages(file_bytes, filename)
        chunks_meta = chunk_structured_pages(pages, target_chars=2048, overlap_chars=256)
        if not chunks_meta:
            raise ValueError("Document contained no extractable text.")
        vectors, emb_model = await self.embed_texts([c["content"] for c in chunks_meta])
        doc = KnowledgeDocumentModel(
            id=target_id, user_id=user_id, session_id=session_id, filename=filename,
            content_type=content_type or "text/plain", content_sha256=content_sha256,
            status="ready", file_path=file_path, char_count=sum(len(p.text) for p in pages),
            chunk_count=len(chunks_meta), parser_used=parser_used,
        )
        db.add(doc)
        for item, vec in zip(chunks_meta, vectors):
            db.add(KnowledgeChunkModel(
                id=f"chk_{uuid.uuid4().hex[:12]}", document_id=target_id, user_id=user_id, session_id=session_id,
                chunk_index=item["chunk_index"], page_number=item.get("page_number"),
                section_heading=item.get("section_heading"), content=item["content"], embedding=vec, embedding_model=emb_model,
            ))
        await db.commit()
        await db.refresh(doc)
        return doc

    async def list_documents(self, db: AsyncSession, user_id: str, session_id: Optional[str] = None) -> list[KnowledgeDocumentModel]:
        stmt = select(KnowledgeDocumentModel).where(KnowledgeDocumentModel.user_id == user_id)
        if session_id:
            stmt = stmt.where(KnowledgeDocumentModel.session_id == session_id)
        return list((await db.execute(stmt.order_by(KnowledgeDocumentModel.created_at.desc()))).scalars().all())

    async def delete_document(self, db: AsyncSession, doc_id: str, user_id: str) -> bool:
        doc = await db.get(KnowledgeDocumentModel, doc_id)
        if not doc:
            return False
        if doc.user_id != user_id:
            raise PermissionError("Cannot delete another user's knowledge document.")
        raw_path = doc.file_path
        await db.execute(delete(KnowledgeChunkModel).where(KnowledgeChunkModel.document_id == doc_id, KnowledgeChunkModel.user_id == user_id))
        await db.execute(delete(KnowledgeDocumentModel).where(KnowledgeDocumentModel.id == doc_id, KnowledgeDocumentModel.user_id == user_id))
        await db.commit()
        delete_tenant_doc_storage(raw_path, user_id, doc_id)
        return True

    _FILENAME_RE = re.compile(r"([\w\-]+\.(?:pdf|docx|txt|json|md))", re.IGNORECASE)

    async def query_documents(
        self, db: AsyncSession, user_id: str, query: str, top_k: int = 4,
        document_id: Optional[str] = None, document_ids: Optional[list[str]] = None,
        session_id: Optional[str] = None, min_score: float = 0.30,
        filename_filter: Optional[list[str]] = None,
    ) -> list[dict]:
        """
        Metadata-aware RAG retrieval with score thresholding:
        - Extracts explicit filenames from the query and pre-filters by document metadata
        - Applies a strict cosine similarity cutoff (default 0.30 for bge-small-en-v1.5)
        - Never returns more than top_k chunks regardless of candidate count
        """
        t0 = time.perf_counter()

        # --- Filename pre-filtering: extract explicit filenames from the user query ---
        extracted_filenames = [m.group(1) for m in self._FILENAME_RE.finditer(query)]
        effective_filename_filter = list(dict.fromkeys(
            [f for f in (filename_filter or [])] + extracted_filenames
        ))

        query_vecs, _ = await self.embed_texts([query])
        query_vec = query_vecs[0]
        raw_tokens = set(re.findall(r"[a-z0-9_]+", query.lower()))
        q_tokens = {t for t in raw_tokens if len(t) >= 2 and t not in _RAG_STOPWORDS} or raw_tokens

        stmt = (
            select(KnowledgeChunkModel, KnowledgeDocumentModel.filename)
            .join(KnowledgeDocumentModel, KnowledgeChunkModel.document_id == KnowledgeDocumentModel.id)
            .where(KnowledgeChunkModel.user_id == user_id, KnowledgeDocumentModel.status == "ready")
        )
        if document_id:
            stmt = stmt.where(KnowledgeChunkModel.document_id == document_id)
        elif document_ids:
            stmt = stmt.where(KnowledgeChunkModel.document_id.in_(document_ids))
        elif session_id:
            stmt = stmt.where(KnowledgeChunkModel.session_id == session_id)
        elif effective_filename_filter:
            # Pre-filter by filename(s) mentioned in the query before vector similarity
            stmt = stmt.where(KnowledgeDocumentModel.filename.in_(effective_filename_filter))

        rows = (await db.execute(stmt)).all()
        candidates: list[dict] = []
        for chunk, filename in rows:
            dense = (
                cosine_similarity(_local_fallback_embedding(query), _local_fallback_embedding(chunk.content))
                if len(chunk.embedding) != len(query_vec)
                else cosine_similarity(query_vec, chunk.embedding)
            )
            kw = _bm25_keyword_score(q_tokens, chunk.content)
            candidates.append({
                "chunk_id": chunk.id, "document_id": chunk.document_id, "filename": filename,
                "chunk_index": chunk.chunk_index, "page_number": chunk.page_number,
                "section_heading": chunk.section_heading, "chunk_text": chunk.content, "content": chunk.content,
                "dense": max(0.0, float(dense)), "kw": float(kw), "embedding_model": chunk.embedding_model,
            })

        if not candidates:
            return []

        # Reciprocal Rank Fusion (RRF) across dense vector rank + BM25 rank
        dense_ranked = sorted(range(len(candidates)), key=lambda i: candidates[i]["dense"], reverse=True)
        kw_ranked = sorted(range(len(candidates)), key=lambda i: candidates[i]["kw"], reverse=True)
        d_rank = {idx: r + 1 for r, idx in enumerate(dense_ranked)}
        k_rank = {idx: r + 1 for r, idx in enumerate(kw_ranked)}

        latency_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        scored: list[dict] = []
        for i, item in enumerate(candidates):
            rrf = (1.0 / (60 + d_rank[i])) + (1.0 / (60 + k_rank[i]))
            sim = round(max(item["dense"], (0.65 * item["dense"]) + (0.35 * item["kw"])), 4)
            # Calibrated relevance gate: bge-small-en-v1.5 has an isotropic baseline around 0.48-0.58
            # on unrelated English sentences with 0 keyword overlap. Require stronger semantic or hybrid signal
            # when strict general-KB filtering (min_score >= 0.40) is requested without explicit filename filters.
            if min_score >= 0.40 and not effective_filename_filter and item.get("embedding_model") == "BAAI/bge-small-en-v1.5":
                if sim < 0.63 and not (sim >= 0.55 and item["kw"] >= 0.15):
                    continue
            elif sim < min_score and (min_score >= 0.40 or item["kw"] < 0.25):
                continue
            item["similarity_score"] = sim
            item["score"] = sim
            item["rrf_score"] = round(rrf, 6)
            item["latency_ms"] = latency_ms
            scored.append(item)

        scored.sort(key=lambda x: (x["rrf_score"], x["similarity_score"]), reverse=True)
        return scored[:top_k]


rag_service = RagService()
