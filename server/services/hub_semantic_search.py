"""Hybrid Semantic (all-MiniLM-L6-v2 + SQLite cache) + BM25 search for Model Hub."""
from __future__ import annotations

import json
import logging
import math
import os
import re
import sqlite3
from collections import Counter
from typing import Any, Dict, List, Optional, Tuple

logger = logging.getLogger("kultura.services.hub_semantic_search")

_DB_PATH = os.path.join(os.getenv("DATA_DIR", "/data"), "hub_embeddings.db")
if not os.path.isdir(os.path.dirname(_DB_PATH)):
    _DB_PATH = "/tmp/hub_embeddings.db"

_embedder = None
_embedder_failed = False


def _get_embedder():
    global _embedder, _embedder_failed
    if _embedder is not None:
        return _embedder
    if _embedder_failed:
        return None
    try:
        from sentence_transformers import SentenceTransformer  # type: ignore

        _embedder = SentenceTransformer("all-MiniLM-L6-v2")
        logger.info("Loaded sentence-transformers all-MiniLM-L6-v2 for Model Hub search")
        return _embedder
    except Exception as exc:
        _embedder_failed = True
        logger.warning("sentence-transformers unavailable (%s); falling back to BM25/substring search", exc)
        return None


def _ensure_db() -> sqlite3.Connection:
    conn = sqlite3.connect(_DB_PATH)
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS model_embeddings (
            repo_id TEXT NOT NULL,
            last_modified TEXT NOT NULL,
            embedding_json TEXT NOT NULL,
            PRIMARY KEY (repo_id, last_modified)
        )
        """
    )
    return conn


def _model_text(m: Dict[str, Any]) -> str:
    tags = " ".join(m.get("tags") or [])
    return " ".join(
        str(x)
        for x in [
            m.get("id") or m.get("name") or "",
            m.get("author") or "",
            m.get("pipeline_tag") or "",
            tags,
            m.get("description") or "",
            m.get("total_params_formatted") or m.get("param_size_b") or "",
            m.get("quant") or "",
            m.get("category") or "",
        ]
        if x
    )


def _tokenize(text: str) -> List[str]:
    return re.findall(r"[a-z0-9]{2,}", text.lower())


def _cosine(a: List[float], b: List[float]) -> float:
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    if na == 0.0 or nb == 0.0:
        return 0.0
    return dot / (na * nb)


def _bm25_scores(query_tokens: List[str], docs_tokens: List[List[str]]) -> List[float]:
    if not query_tokens or not docs_tokens:
        return [0.0] * len(docs_tokens)
    try:
        from rank_bm25 import BM25Okapi  # type: ignore

        bm25 = BM25Okapi(docs_tokens)
        raw = list(bm25.get_scores(query_tokens))
    except Exception:
        # Lightweight pure-Python BM25 fallback
        n_docs = len(docs_tokens)
        avgdl = sum(len(d) for d in docs_tokens) / max(1, n_docs)
        df = Counter()
        for d in docs_tokens:
            for t in set(d):
                df[t] += 1
        raw = []
        k1, b = 1.5, 0.75
        for d in docs_tokens:
            tf = Counter(d)
            dl = len(d)
            score = 0.0
            for qt in query_tokens:
                if qt not in tf:
                    continue
                idf = math.log((n_docs - df[qt] + 0.5) / (df[qt] + 0.5) + 1.0)
                num = tf[qt] * (k1 + 1.0)
                den = tf[qt] + k1 * (1.0 - b + b * dl / max(1.0, avgdl))
                score += idf * (num / den)
            raw.append(score)
    mx = max(raw) if raw else 0.0
    return [s / mx if mx > 0 else 0.0 for s in raw]


def _pipeline_to_category(pipeline_tag: Optional[str]) -> Optional[str]:
    if not pipeline_tag:
        return None
    pt = pipeline_tag.lower()
    if "audio" in pt or "speech" in pt or "tts" in pt or "asr" in pt:
        return "audio"
    if "video" in pt:
        return "video"
    if "image" in pt or "vision" in pt or "visual" in pt:
        return "vision"
    if "code" in pt:
        return "code"
    if "text-generation" in pt or "summarization" in pt or "feature-extraction" in pt:
        return "llm"
    return None


def hybrid_search_models(query: str, models: List[Dict[str, Any]]) -> Dict[str, Any]:
    """Rank models using 0.6 * cosine_sim + 0.4 * BM25, with SQLite embedding cache."""
    if not query.strip() or not models:
        return {"results": models, "detected_category": None, "mode": "passthrough"}

    docs_text = [_model_text(m) for m in models]
    docs_tokens = [_tokenize(t) for t in docs_text]
    q_tokens = _tokenize(query)
    bm25_norm = _bm25_scores(q_tokens, docs_tokens)

    embedder = _get_embedder()
    cos_scores = [0.0] * len(models)
    mode = "bm25_fallback"

    if embedder is not None:
        try:
            conn = _ensure_db()
            q_vec = embedder.encode(query).tolist()
            to_embed_idx: List[int] = []
            to_embed_txt: List[str] = []
            vecs: List[Optional[List[float]]] = [None] * len(models)

            for i, m in enumerate(models):
                repo_id = str(m.get("id") or m.get("name") or i)
                lm = str(m.get("last_modified") or m.get("lastModified") or "v1")
                row = conn.execute(
                    "SELECT embedding_json FROM model_embeddings WHERE repo_id=? AND last_modified=?",
                    (repo_id, lm),
                ).fetchone()
                if row:
                    vecs[i] = json.loads(row[0])
                else:
                    to_embed_idx.append(i)
                    to_embed_txt.append(docs_text[i])

            if to_embed_txt:
                new_vecs = embedder.encode(to_embed_txt).tolist()
                for idx, vec in zip(to_embed_idx, new_vecs):
                    vecs[idx] = vec
                    m = models[idx]
                    repo_id = str(m.get("id") or m.get("name") or idx)
                    lm = str(m.get("last_modified") or m.get("lastModified") or "v1")
                    conn.execute(
                        "INSERT OR REPLACE INTO model_embeddings (repo_id, last_modified, embedding_json) VALUES (?, ?, ?)",
                        (repo_id, lm, json.dumps(vec)),
                    )
                conn.commit()
            conn.close()

            cos_scores = [max(0.0, _cosine(q_vec, v)) if v is not None else 0.0 for v in vecs]
            mode = "hybrid_vector_bm25"
        except Exception as exc:
            logger.warning("Vector embedding failed (%s); using BM25 fallback", exc)

    scored: List[Tuple[float, Dict[str, Any]]] = []
    q_set = set(q_tokens)
    for i, m in enumerate(models):
        final_score = (0.6 * cos_scores[i] + 0.4 * bm25_norm[i]) if mode == "hybrid_vector_bm25" else bm25_norm[i]
        # Build "Why these?" chips from matching tags/fields
        why: List[str] = []
        for tag in (m.get("tags") or [])[:12]:
            tl = tag.lower()
            if any(qt in tl for qt in q_set) or (m.get("pipeline_tag") and tl == m.get("pipeline_tag", "").lower()):
                why.append(tag)
        if m.get("pipeline_tag") and m["pipeline_tag"] not in why:
            why.insert(0, m["pipeline_tag"])
        scored.append(
            (
                final_score,
                {
                    **m,
                    "search_score": round(final_score, 4),
                    "why_these": why[:3],
                },
            )
        )

    scored.sort(key=lambda x: x[0], reverse=True)
    ranked = [item for _, item in scored if item["search_score"] > 0] or [item for _, item in scored[:10]]
    detected_cat = _pipeline_to_category(ranked[0].get("pipeline_tag")) if ranked else None

    return {
        "results": ranked,
        "detected_category": detected_cat,
        "mode": mode,
    }
