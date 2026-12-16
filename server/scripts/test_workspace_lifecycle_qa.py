"""
Kultura Workspace, RAG Ingestion, Cross-Model Context & Provider Lifecycle QA Suite
Tests file parsing, RAG grounding citations, vision-safe cross-model handoff,
prompt editing/branching validation, and strict RBAC on file/session/provider endpoints.
"""

import asyncio
from io import BytesIO
from pathlib import Path
import shutil
import sys
from unittest.mock import AsyncMock, patch

SERVER_DIR = str(Path(__file__).resolve().parents[1])
if SERVER_DIR not in sys.path:
    sys.path.insert(0, SERVER_DIR)

from fastapi import FastAPI
import httpx

from database import get_db
from models import UserModel
from routers.files import router as files_router
from routers.providers import router as providers_router
from routers.session_edit import router as session_edit_router
from services.auth import get_current_user
from services.context_manager import prepare_cross_model_context
from services.file_parser import (
    PageText,
    UPLOAD_ROOT,
    chunk_pages,
    extract_pages_standalone,
    save_raw_upload,
    validate_uploaded_file,
)
from services.permissions import (
    PERMISSION_CHAT_CREATE,
    PERMISSION_MODELS_LOAD,
    PERMISSION_PROVIDERS_MANAGE,
    PERMISSION_SESSIONS_MANAGE,
    has_permission,
)
from core.registry import PROVIDER_REGISTRY
from services.rag_grounding import (
    RAG_GROUNDING_SYSTEM_RULES,
    format_rag_grounding_block,
    format_rag_sources,
)


def test_file_validation_and_safe_disk_storage():
    assert validate_uploaded_file("spec.pdf", "application/pdf") == ".pdf"
    assert validate_uploaded_file("data.json", "application/json") == ".json"
    assert validate_uploaded_file("report.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document") == ".docx"
    assert validate_uploaded_file("notes.md", "text/markdown") == ".md"
    assert validate_uploaded_file("plain.txt", "text/plain; charset=utf-8") == ".txt"

    for bad_name, bad_mime in [
        ("malware.exe", "application/octet-stream"),
        ("script.sh", "application/x-sh"),
        ("page.html", "text/html"),
    ]:
        try:
            validate_uploaded_file(bad_name, bad_mime)
            raise AssertionError(f"Expected ValueError for {(bad_name, bad_mime)}")
        except ValueError:
            pass

    user_id = "../evil_user"
    saved = save_raw_upload(user_id, "file_test1", "../../etc/passwd.txt", b"hello sovereign world")
    saved_path = Path(saved).resolve()
    assert str(saved_path).startswith(str(UPLOAD_ROOT))
    assert saved_path.read_bytes() == b"hello sovereign world"
    shutil.rmtree(saved_path.parent, ignore_errors=True)
    print(" ✅ File MIME validation & traversal-safe disk storage passed")


def test_json_and_overlap_chunking():
    sample_json = b'{"cluster": {"gpu": "RTX 4090", "vram_gb": 24}, "engines": ["ollama", "llamacpp"]}'
    pages, parser = extract_pages_standalone(sample_json, ".json")
    assert parser == "json" and len(pages) == 1
    assert "cluster.gpu: RTX 4090" in pages[0].text
    assert "engines[1]: llamacpp" in pages[0].text

    long_words = " ".join(f"token{i}" for i in range(600))
    chunks = chunk_pages([PageText(page_number=2, text=long_words)], chunk_chars=800, overlap_chars=120)
    assert len(chunks) >= 4
    assert all(c["page_number"] == 2 for c in chunks)
    assert chunks[0]["chunk_index"] == 0 and chunks[1]["chunk_index"] == 1
    # Verify genuine overlap between consecutive chunks
    tail_words = set(chunks[0]["content"].split()[-10:])
    head_words = set(chunks[1]["content"].split()[:25])
    assert tail_words & head_words, "Expected chunk overlap between chunk 0 and chunk 1"
    print(" ✅ JSON key-path flattening & overlap chunking passed")


def test_rag_citations_and_cross_model_handoff():
    matches = [
        {"document_id": "doc_1", "filename": "architecture.pdf", "page_number": 3, "chunk_index": 1, "content": "Kultura uses mutually exclusive VRAM locks."}
    ]
    block = format_rag_grounding_block(matches)
    assert '<doc id="1" source="architecture.pdf" page="3" chunk="1">' in block
    assert "Kultura uses mutually exclusive VRAM locks." in block
    assert "</context>" in block
    sources = format_rag_sources(matches)
    assert len(sources) == 1 and sources[0]["type"] == "document" and "p.3" in sources[0]["domain"]

    raw_history = [
        {"role": "user", "content": "Analyze diagram", "attachments": [{"id": "img1", "name": "arch.png", "type": "image/png", "data": "data:image/png;base64,AAA"}]},
        {"role": "assistant", "content": "<think>Inspecting image layers</think>It shows two containers."},
        {"role": "user", "content": "Old follow up " + ("X" * 1800)},
        {"role": "assistant", "content": "Old answer " + ("Y" * 1800)},
        {"role": "user", "content": "Summarize constraints from architecture.pdf"},
    ]
    ctx = prepare_cross_model_context(
        raw_history,
        system_prompt="You are a concise engineer.",
        enable_thinking=False,
        num_ctx=1024,
        target_supports_vision=False,
        has_rag_sources=True,
    )
    sys_msg = ctx[0]["content"]
    assert RAG_GROUNDING_SYSTEM_RULES in sys_msg
    assert "[Rolling Context Summary of Earlier Turns]" in sys_msg
    assert all("Inspecting image layers" not in m["content"] for m in ctx)
    assert not any(a.get("type", "").startswith("image/") for m in ctx for a in (m.get("attachments") or []))
    print(" ✅ RAG citation formatting & vision-safe cross-model compaction passed")


async def test_provider_registry_and_rbac_routes():
    assert PROVIDER_REGISTRY["ollama"].kind == "docker"
    assert PROVIDER_REGISTRY["llamacpp"].kind == "docker"
    assert PROVIDER_REGISTRY["koboldcpp"].kind == "docker"
    assert PROVIDER_REGISTRY["lmstudio"].kind == "external"
    assert PROVIDER_REGISTRY["jan"].kind == "external"

    app = FastAPI()
    app.include_router(providers_router)
    app.include_router(files_router)
    app.include_router(session_edit_router)

    async def fake_db():
        yield None

    app.dependency_overrides[get_db] = fake_db

    def _set_user(u):
        async def _dep():
            return u
        app.dependency_overrides[get_current_user] = _dep

    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
        # 1. Unauthenticated requests must fail with 401
        assert (await client.post("/api/providers/ollama/start")).status_code == 401
        assert (await client.post("/api/providers/ollama/stop")).status_code == 401
        assert (await client.post("/api/files/upload", files={"file": ("a.txt", b"hi", "text/plain")})).status_code == 401
        assert (await client.post("/api/sessions/s1/messages/m1/edit", json={"content": "updated"})).status_code == 401

        # 2. Standard user lacks providers:manage -> 403 on Docker start/stop, allowed for external probe
        std_user = UserModel(id="u_std", email="std@local", role="user", is_active=True)
        _set_user(std_user)
        assert has_permission(std_user, PERMISSION_MODELS_LOAD)
        assert not has_permission(std_user, PERMISSION_PROVIDERS_MANAGE)

        assert (await client.post("/api/providers/ollama/start")).status_code == 403
        assert (await client.post("/api/providers/llamacpp/stop")).status_code == 403

        with patch("services.provider_manager.provider_manager.start_provider", new=AsyncMock(return_value={"provider": "lmstudio", "lifecycle_state": "online", "progress": 100})):
            ext_res = await client.post("/api/providers/lmstudio/start")
            assert ext_res.status_code == 200 and ext_res.json()["lifecycle_state"] == "online"

        # 3. Inactive / restricted role blocked with 403 on files & session edit
        guest = UserModel(id="u_guest", email="guest@local", role="guest", is_active=True)
        _set_user(guest)
        assert not has_permission(guest, PERMISSION_CHAT_CREATE)
        assert not has_permission(guest, PERMISSION_SESSIONS_MANAGE)
        assert (await client.post("/api/files/upload", files={"file": ("a.txt", b"hi", "text/plain")})).status_code == 403
        assert (await client.post("/api/sessions/s1/messages/m1/edit", json={"content": "updated"})).status_code == 403

        # 4. Admin allowed to invoke docker_managed lifecycle
        admin = UserModel(id="u_admin", email="admin@local", role="admin", is_active=True)
        _set_user(admin)
        with patch("services.provider_manager.provider_manager.start_provider", new=AsyncMock(return_value={"provider": "ollama", "lifecycle_state": "starting", "progress": 15})):
            adm_res = await client.post("/api/providers/ollama/start")
            assert adm_res.status_code == 200 and adm_res.json()["lifecycle_state"] == "starting"

    print(" ✅ Provider registry & strict RBAC route enforcement passed")


if __name__ == "__main__":
    print("=" * 72)
    print("  KULTURA WORKSPACE, RAG & PROVIDER LIFECYCLE QA")
    print("=" * 72)
    test_file_validation_and_safe_disk_storage()
    test_json_and_overlap_chunking()
    test_rag_citations_and_cross_model_handoff()
    asyncio.run(test_provider_registry_and_rbac_routes())
    print("All workspace & provider lifecycle checks passed.")
