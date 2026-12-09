"""
Kultura Document Storage, Parsing & Semantic Chunking Service
Supports PDF, DOCX, JSON, TXT, and Markdown with safe on-disk storage and page-aware chunking.
"""

from dataclasses import dataclass
from io import BytesIO
import json
from pathlib import Path
import re
from typing import Any, List, Optional

ALLOWED_EXTS = {".pdf", ".json", ".docx", ".txt", ".md", ".markdown"}
ALLOWED_MIMES = {
    "application/pdf",
    "application/json",
    "text/json",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "text/plain",
    "text/markdown",
    "text/x-markdown",
    "application/octet-stream",  # Browser fallback when extension is validated
}
UPLOAD_ROOT = Path("./uploads").resolve()


@dataclass
class PageText:
    page_number: Optional[int]
    text: str


def validate_uploaded_file(filename: str, content_type: Optional[str]) -> str:
    ext = Path(filename or "").suffix.lower()
    if ext not in ALLOWED_EXTS:
        raise ValueError(f"Unsupported file extension '{ext or 'none'}'. Allowed: PDF, JSON, DOCX, TXT, MD.")
    mime = (content_type or "text/plain").split(";")[0].strip().lower()
    if mime and mime not in ALLOWED_MIMES:
        raise ValueError(f"Unsupported MIME type '{mime}'.")
    return ext


def save_raw_upload(user_id: str, file_id: str, filename: str, raw_bytes: bytes) -> str:
    safe_user = re.sub(r"[^A-Za-z0-9._-]", "_", user_id or "anon")
    safe_name = re.sub(r"[^A-Za-z0-9._-]", "_", Path(filename or "upload.txt").name)[:120]
    target_dir = (UPLOAD_ROOT / safe_user).resolve()
    target_dir.mkdir(parents=True, exist_ok=True)
    target_path = (target_dir / f"{file_id}_{safe_name}").resolve()
    if not str(target_path).startswith(str(target_dir)):
        raise ValueError("Invalid upload path.")
    target_path.write_bytes(raw_bytes)
    return str(target_path)


def _flatten_json(obj: Any, prefix: str = "") -> List[str]:
    lines: List[str] = []
    if isinstance(obj, dict):
        for k, v in obj.items():
            nxt = f"{prefix}.{k}" if prefix else str(k)
            lines.extend(_flatten_json(v, nxt))
    elif isinstance(obj, list):
        for i, item in enumerate(obj):
            lines.extend(_flatten_json(item, f"{prefix}[{i}]"))
    else:
        val = json.dumps(obj, ensure_ascii=False) if not isinstance(obj, str) else obj
        lines.append(f"{prefix}: {val}" if prefix else str(val))
    return lines


def extract_pages_standalone(file_bytes: bytes, ext: str) -> tuple[List[PageText], str]:
    if ext == ".pdf":
        from pypdf import PdfReader

        reader = PdfReader(BytesIO(file_bytes))
        pages = [
            PageText(page_number=idx + 1, text=(page.extract_text() or "").strip())
            for idx, page in enumerate(reader.pages)
        ]
        return [p for p in pages if p.text], "pypdf"

    if ext == ".docx":
        from docx import Document

        doc = Document(BytesIO(file_bytes))
        blocks = [p.text.strip() for p in doc.paragraphs if p.text.strip()]
        for tbl in doc.tables:
            for row in tbl.rows:
                cells = [c.text.strip() for c in row.cells if c.text.strip()]
                if cells:
                    blocks.append(" | ".join(cells))
        return ([PageText(page_number=None, text="\n".join(blocks))] if blocks else []), "docx"

    if ext == ".json":
        parsed = json.loads(file_bytes.decode("utf-8", errors="replace"))
        flat = "\n".join(_flatten_json(parsed))
        return ([PageText(page_number=None, text=flat)] if flat.strip() else []), "json"

    text = file_bytes.decode("utf-8", errors="replace").strip()
    return ([PageText(page_number=None, text=text)] if text else []), "native"


def chunk_pages(
    pages: List[PageText],
    chunk_chars: int = 2400,
    overlap_chars: int = 320,
) -> List[dict]:
    """Split extracted pages into ~600-token chunks with ~13% overlap preserving page numbers."""
    results: List[dict] = []
    chunk_idx = 0
    step = max(1, chunk_chars - overlap_chars)

    for page in pages:
        cleaned = " ".join(page.text.split())
        if not cleaned:
            continue
        start = 0
        while start < len(cleaned):
            end = min(len(cleaned), start + chunk_chars)
            if end < len(cleaned):
                ws = cleaned.rfind(" ", start + int(chunk_chars * 0.6), end)
                if ws > start:
                    end = ws
            piece = cleaned[start:end].strip()
            if piece:
                results.append({"content": piece, "page_number": page.page_number, "chunk_index": chunk_idx})
                chunk_idx += 1
            if end >= len(cleaned):
                break
            start = max(start + 1, end - overlap_chars) if step > 0 else end
    return results
