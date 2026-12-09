"""
Kultura RAG Grounding & Citation Formatter
Constructs strict-grounding retrieval prompts and document citation payloads for SSE sources.
"""

from typing import Dict, List, Any


RAG_GROUNDING_SYSTEM_RULES = (
    "Uploaded Knowledge Base Grounding Rules:\n"
    "1. Cite source filenames explicitly when answering from uploaded files (e.g., [filename]).\n"
    "2. Never fabricate facts, figures, or quotes not supported by retrieved excerpts.\n"
    "3. If the uploaded documents do not contain enough information to answer, state clearly what is missing."
)


MAX_RAG_CONTEXT_TOKENS = 1200
CHARS_PER_TOKEN = 4


def format_rag_grounding_block(
    matches: List[Dict[str, Any]],
    max_tokens: int = MAX_RAG_CONTEXT_TOKENS,
) -> str:
    if not matches:
        return ""
    header = "Uploaded File Excerpts (Cite these exact filenames in your answer):"
    max_chars = max(400, max_tokens * CHARS_PER_TOKEN)
    used_chars = len(header)
    lines = [header]

    for i, m in enumerate(matches, start=1):
        fname = m.get("filename", "document")
        page = f", p.{m['page_number']}" if m.get("page_number") else ""
        cidx = m.get("chunk_index", 0)
        prefix = f"[{i}] Source: {fname}{page} (chunk #{cidx})\n"
        remaining = max_chars - used_chars - len(prefix) - 4
        if remaining <= 60:
            break
        excerpt = (m.get("content") or "").strip()[: min(1400, remaining)]
        if not excerpt:
            continue
        block = f"{prefix}{excerpt}"
        lines.append(block)
        used_chars += len(block) + 2

    return "\n\n".join(lines) if len(lines) > 1 else ""


def format_rag_sources(matches: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    sources: List[Dict[str, Any]] = []
    seen = set()
    for i, m in enumerate(matches, start=1):
        key = (m.get("document_id"), m.get("chunk_index"))
        if key in seen:
            continue
        seen.add(key)
        page_label = f"p.{m['page_number']} · " if m.get("page_number") else ""
        sources.append({
            "index": i,
            "type": "document",
            "title": m.get("filename", "Uploaded Document"),
            "url": f"#rag-{m.get('document_id', '')}",
            "domain": f"{page_label}chunk #{m.get('chunk_index', 0)}",
            "snippet": (m.get("content") or "")[:240],
        })
    return sources
