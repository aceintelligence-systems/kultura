"""
Kultura RAG Validation, Tenant Disk Storage & Structure-Aware Chunking
Enforces strict file-size caps, extension + magic-byte checks, SHA-256 deduplication,
tenant-isolated disk storage (/data/uploads/{user_id}/{doc_id}/), and markdown-aware chunking.
"""

import hashlib
import json
import os
from pathlib import Path
import re
import shutil
from typing import Any, Dict, List, Optional

from config import settings
from services.file_parser import PageText

MAX_RAG_BYTES = 25 * 1024 * 1024
ALLOWED_RAG_EXTS = {".txt", ".md", ".markdown", ".json", ".csv", ".pdf", ".docx"}


def _resolve_upload_root() -> Path:
    preferred = Path(settings.DATA_UPLOAD_DIR)
    try:
        preferred.mkdir(parents=True, exist_ok=True)
        if os.access(preferred, os.W_OK):
            return preferred.resolve()
    except OSError:
        pass
    fallback = Path("./uploads").resolve()
    fallback.mkdir(parents=True, exist_ok=True)
    return fallback


def sanitize_filename(filename: str) -> str:
    clean = re.sub(r"[^A-Za-z0-9._-]", "_", Path(filename or "document.txt").name).strip("._")
    return (clean or "document.txt")[:160]


def validate_rag_upload(filename: str, content_type: Optional[str], raw: bytes) -> tuple[str, str]:
    """Validate extension, magic bytes, and content hash; returns (ext, sha256_hex)."""
    if not raw:
        raise ValueError("Uploaded document is empty.")
    if len(raw) > MAX_RAG_BYTES:
        raise OverflowError("Document exceeds 25 MB limit.")

    ext = Path(filename or "").suffix.lower()
    if ext not in ALLOWED_RAG_EXTS:
        raise ValueError(f"Unsupported extension '{ext or 'none'}'. Allowed: TXT, MD, JSON, CSV, PDF, DOCX.")

    if ext == ".pdf" and not raw.lstrip()[:8].startswith(b"%PDF-"):
        raise ValueError("Invalid PDF signature: file header does not start with %PDF-.")
    elif ext == ".docx" and not (raw.startswith(b"PK\x03\x04") or raw.startswith(b"PK\x05\x06")):
        raise ValueError("Invalid DOCX signature: file is not a valid ZIP OOXML archive.")
    elif ext == ".json":
        try:
            json.loads(raw.decode("utf-8"))
        except Exception:
            raise ValueError("Invalid JSON file: must be valid UTF-8 JSON.")
    elif ext in (".txt", ".md", ".markdown", ".csv"):
        if b"\x00" in raw[:8192]:
            raise ValueError("Binary bytes detected inside plain text upload.")
        try:
            raw.decode("utf-8")
        except UnicodeDecodeError:
            raise ValueError("Text upload must be valid UTF-8.")

    return ext, hashlib.sha256(raw).hexdigest()


def save_tenant_doc_bytes(user_id: str, doc_id: str, filename: str, raw: bytes) -> str:
    safe_user = re.sub(r"[^A-Za-z0-9._-]", "_", user_id or "anon")
    safe_doc = re.sub(r"[^A-Za-z0-9._-]", "_", doc_id)
    root = _resolve_upload_root()
    doc_dir = (root / safe_user / safe_doc).resolve()
    if not doc_dir.is_relative_to(root):
        raise ValueError("Invalid tenant upload directory.")
    doc_dir.mkdir(parents=True, exist_ok=True)
    target = (doc_dir / sanitize_filename(filename)).resolve()
    if not target.is_relative_to(doc_dir):
        raise ValueError("Invalid upload target path.")
    target.write_bytes(raw)
    return str(target)


def delete_tenant_doc_storage(file_path: Optional[str], user_id: str, doc_id: str) -> None:
    if not file_path:
        return
    try:
        root = _resolve_upload_root()
        target = Path(file_path).resolve()
        if target.is_relative_to(root):
            doc_dir = target.parent
            if doc_dir.name == re.sub(r"[^A-Za-z0-9._-]", "_", doc_id):
                shutil.rmtree(doc_dir, ignore_errors=True)
            else:
                target.unlink(missing_ok=True)
    except Exception:
        pass


def chunk_structured_pages(
    pages: List[PageText], target_chars: int = 2048, overlap_chars: int = 256
) -> List[Dict[str, Any]]:
    """
    Structure-aware chunker (~512 tokens, ~64-token overlap) tracking markdown section headings
    and page numbers across split boundaries.
    """
    results: List[Dict[str, Any]] = []
    chunk_idx = 0
    step = max(1, target_chars - overlap_chars)
    current_heading: Optional[str] = None

    for page in pages:
        sections: List[tuple[Optional[str], str]] = []
        buf: List[str] = []
        for raw_line in (page.text or "").splitlines():
            stripped = raw_line.strip()
            heading_match = re.match(r"^#{1,6}\s+(.+)$", stripped)
            page_marker = re.match(r"^##\s*Page\s+(\d+)$", stripped, re.IGNORECASE)
            if page_marker:
                continue
            if heading_match:
                if buf:
                    sections.append((current_heading, "\n".join(buf).strip()))
                    buf = []
                current_heading = heading_match.group(1).strip()[:250]
            else:
                buf.append(raw_line)
        if buf:
            sections.append((current_heading, "\n".join(buf).strip()))

        for sec_heading, sec_text in sections:
            cleaned = " ".join(sec_text.split())
            if not cleaned:
                continue
            start = 0
            while start < len(cleaned):
                end = min(len(cleaned), start + target_chars)
                if end < len(cleaned):
                    ws = cleaned.rfind(" ", start + int(target_chars * 0.6), end)
                    if ws > start:
                        end = ws
                piece = cleaned[start:end].strip()
                if piece:
                    results.append({
                        "content": piece,
                        "page_number": page.page_number,
                        "section_heading": sec_heading,
                        "chunk_index": chunk_idx,
                    })
                    chunk_idx += 1
                if end >= len(cleaned):
                    break
                start = max(start + 1, end - overlap_chars) if step > 0 else end

    return results
