"""
Comprehensive Security, Concurrency, VRAM Co-Residency, Sidecar, MCP & Integration QA Tests
"""

import asyncio
import json
from pathlib import Path
import sys
import tempfile
from unittest.mock import AsyncMock, MagicMock, patch

SERVER_DIR = Path(__file__).resolve().parent.parent
MCP_DIR = SERVER_DIR.parent / "docker-services" / "mcp"
ALT_MCP_DIR = Path("/tmp/mcp_sec")
for p in (str(SERVER_DIR), str(MCP_DIR), str(ALT_MCP_DIR)):
    if p not in sys.path:
        sys.path.insert(0, p)

from fastapi import FastAPI
import httpx

from services.file_parser import PageText
from services.integration_templates import build_coding_agents_manifest
from services.mcp_guard import McpRateLimiter, RateLimitExceeded, prevalidate_mcp_call
from services.provider_manager import ProviderLifecycleManager
from services.rag_validation import chunk_structured_pages, validate_rag_upload
from services.sidecar_health import collect_sidecar_health
from services.vram_manager import VramManager
import security as mcp_sec


def test_vram_smart_coresidency_and_lru():
    vm = VramManager()
    vm.mark_loaded("ollama", "nomic-embed-text:latest", 450.0)
    vm._resident[("ollama", "nomic-embed-text:latest")]["loaded_at"] = 100.0
    vm.mark_loaded("ollama", "qwen3.5:0.8b", 700.0)
    vm._resident[("ollama", "qwen3.5:0.8b")]["loaded_at"] = 200.0

    # Enough free VRAM (>= 1200 + 300 = 1500) -> NO evictions, co-residency preserved!
    assert vm.plan_evictions("ollama", "qwen3.5:4b", 1200.0, free_mb=1650.0) == []

    # Tight free VRAM (900 < 1500) -> evicts ONLY oldest LRU ("nomic-embed-text:latest")!
    ev = vm.plan_evictions("ollama", "qwen3.5:4b", 1200.0, free_mb=900.0)
    assert len(ev) == 1 and ev[0]["model"] == "nomic-embed-text:latest"


def test_mutually_exclusive_provider_lifecycle():
    async def _run():
        pm = ProviderLifecycleManager()
        mock_docker = MagicMock()
        mock_docker.get_container_status.return_value = {"exists": True, "running": False}
        mock_docker.start_container = AsyncMock(return_value=True)
        mock_docker.stop_container = AsyncMock(return_value=True)

        fake_prov = MagicMock()
        fake_prov.display_name = "llama.cpp"
        fake_prov.check_health = AsyncMock(return_value=True)
        fake_prov.unload = AsyncMock(return_value=True)
        fake_prov.stop_runtime = AsyncMock(return_value=True)
        fake_prov.start_runtime = AsyncMock(return_value=(True, None))

        with patch("services.provider_manager.docker_manager", mock_docker), patch(
            "services.provider_manager.get_provider", return_value=fake_prov
        ):
            # Simulate Ollama (default compose engine) already online.
            pm._states["ollama"] = {
                "provider": "ollama", "stage": "ready", "progress": 100,
                "label": "Online", "lifecycle_state": "online",
            }
            pm._active_provider = "ollama"

            await pm.start_provider("llamacpp")
            for _ in range(50):
                if pm._states.get("llamacpp", {}).get("lifecycle_state") in ("online", "error"):
                    break
                await asyncio.sleep(0.02)

            # Starting llamacpp must stop every peer container first (strict mutual exclusion).
            stopped = [call.args[0] for call in mock_docker.stop_container.await_args_list]
            assert "kultura-ollama" in stopped
            assert "kultura-koboldcpp" in stopped
            assert pm.is_bridge_disconnected("ollama")
            assert not pm.is_bridge_disconnected("llamacpp")
            assert pm._states["llamacpp"]["lifecycle_state"] == "online"
            # Ollama stays offline even if its endpoint is still reachable (e.g. host fallback).
            assert pm.get_snapshot("ollama", True, True)["lifecycle_state"] == "offline"

            # Stopping the active engine stops only its own container.
            mock_docker.stop_container.reset_mock()
            await pm.stop_provider("llamacpp")
            mock_docker.stop_container.assert_called_once_with("kultura-llamacpp", timeout=10)
            assert pm._states["llamacpp"]["lifecycle_state"] == "offline"

            # Starting an external bridge also takes exclusive control away from peers.
            mock_docker.stop_container.reset_mock()
            await pm.start_provider("lmstudio")
            for _ in range(50):
                if pm._states.get("lmstudio", {}).get("lifecycle_state") in ("online", "error"):
                    break
                await asyncio.sleep(0.02)
            assert pm._states["lmstudio"]["lifecycle_state"] == "online"
            assert pm.is_bridge_disconnected("llamacpp")
            assert pm.get_snapshot("llamacpp", True, True)["lifecycle_state"] == "offline"

    asyncio.run(_run())



def test_provider_specific_engine_launch():
    from services import docker_engine_launcher as launcher

    async def _run():
        captured = []

        def _make_docker():
            client = MagicMock()
            client.containers.get.side_effect = Exception("not found")
            client.containers.run.side_effect = lambda **kwargs: (captured.append(kwargs), MagicMock())[1]
            dm = MagicMock()
            dm.client = client
            dm.has_image.return_value = True
            dm.compose_project = "ai_inference"
            dm.invalidate_discovery = MagicMock()
            return dm

        with patch.object(launcher, "docker_manager", _make_docker()), patch.object(
            launcher, "get_host_models_dir", return_value="/host/models"
        ), patch.object(launcher, "get_network", return_value="ai_inference_kultura-net"):
            ok, err = await launcher._recreate_single_model_container(
                "koboldcpp", "qwen3.5-4b.gguf", None,
                fallback_image="ghcr.io/lostruins/koboldcpp:latest",
            )
            assert ok and err is None
            ok2, err2 = await launcher._recreate_single_model_container(
                "llamacpp", "qwen3.5-4b.gguf", None,
                fallback_image="ghcr.io/ggml-org/llama.cpp:server-cuda",
            )
            assert ok2 and err2 is None

        kobold, llama = captured
        assert kobold["image"] == "ghcr.io/lostruins/koboldcpp:latest"
        assert "entrypoint" not in kobold and "command" not in kobold
        assert kobold["environment"]["KCPP_MODEL"] == "/models/qwen3.5-4b.gguf"
        assert "--port 5001" in kobold["environment"]["KCPP_ARGS"]
        assert "--usecuda" in kobold["environment"]["KCPP_ARGS"]
        assert kobold["environment"]["KCPP_DONT_TUNNEL"] == "true"
        assert kobold["volumes"]["/host/models"]["mode"] == "ro"
        assert any(v["bind"] == "/workspace" for v in kobold["volumes"].values())
        assert kobold["ports"] == {"5001/tcp": 5001}
        assert kobold["network"] == "ai_inference_kultura-net"

        assert llama["image"] == "ghcr.io/ggml-org/llama.cpp:server-cuda"
        assert llama["entrypoint"] == "/app/llama-server"
        assert llama["command"][:2] == ["-m", "/models/qwen3.5-4b.gguf"]
        assert llama["ports"] == {"8080/tcp": 8080}

    asyncio.run(_run())

def test_status_reconciliation_keeps_only_one_provider_online():
    async def _run():
        pm = ProviderLifecycleManager()
        mock_docker = MagicMock()
        mock_docker.get_container_status.return_value = {"exists": True, "running": True}
        mock_docker.stop_container = AsyncMock(return_value=True)
        fake_prov = MagicMock()
        fake_prov.check_health = AsyncMock(return_value=True)
        fake_prov.unload = AsyncMock(return_value=True)
        fake_prov.stop_runtime = AsyncMock(return_value=True)
        fake_prov.start_runtime = AsyncMock(return_value=(True, None))

        with patch("services.provider_manager.docker_manager", mock_docker), patch(
            "services.provider_manager.get_provider", return_value=fake_prov
        ):
            keeper = await pm.enforce_single_active()
            assert keeper == "ollama"  # deterministic default engine wins on conflict
            assert not pm.is_bridge_disconnected("ollama")
            assert pm.is_bridge_disconnected("llamacpp")
            assert pm.is_bridge_disconnected("koboldcpp")

    asyncio.run(_run())


def test_rag_magic_byte_validation_and_structured_chunks():
    ext, digest = validate_rag_upload("spec.pdf", "application/pdf", b"%PDF-1.7 test content")
    assert ext == ".pdf" and len(digest) == 64

    for fname, bad_bytes in [
        ("spoof.pdf", b"NOT_A_PDF_HEADER"),
        ("spoof.docx", b"PLAIN_TEXT_NOT_ZIP"),
        ("broken.json", b"{not valid json"),
        ("bin.txt", b"hello\x00world"),
    ]:
        try:
            validate_rag_upload(fname, None, bad_bytes)
            raise AssertionError(f"Expected ValueError for invalid {fname}")
        except ValueError:
            pass

    md = "# Section Alpha\nFirst sentence.\n\n## Subsection Beta\nSecond detailed paragraph."
    chunks = chunk_structured_pages([PageText(page_number=2, text=md)], target_chars=500, overlap_chars=64)
    assert len(chunks) >= 2
    assert chunks[0]["section_heading"] == "Section Alpha"
    assert chunks[1]["section_heading"] == "Subsection Beta"
    assert all(c["page_number"] == 2 for c in chunks)


def test_mcp_security_hardening_and_rate_limit():
    assert mcp_sec.safe_eval_math("(12.5 * 4) / 2") == 25.0
    for bad_expr in ("__import__('os').system('id')", "True + 1", "2 ** 5000"):
        try:
            mcp_sec.safe_eval_math(bad_expr)
            raise AssertionError(f"Expected error for math expr: {bad_expr}")
        except (ValueError, PermissionError, SyntaxError):
            pass

    with tempfile.TemporaryDirectory() as td:
        root = Path(td)
        (root / "notes.md").write_text("Sovereign notes", encoding="utf-8")
        (root / ".env").write_text("SECRET=123", encoding="utf-8")
        (root / "secret.pem").write_text("PRIVATE", encoding="utf-8")
        (root / "bin.dat").write_bytes(b"\x00\xff\x00")

        p = mcp_sec.resolve_safe_workspace_path(root, "notes.md")
        assert mcp_sec.read_safe_text_prefix(p) == "Sovereign notes"

        for forbidden in ("../etc/passwd", "/etc/passwd", ".env", "secret.pem"):
            try:
                mcp_sec.resolve_safe_workspace_path(root, forbidden)
                raise AssertionError(f"Expected block on {forbidden}")
            except PermissionError:
                pass

        try:
            mcp_sec.read_safe_text_prefix(root / "bin.dat")
            raise AssertionError("Expected ValueError on binary file")
        except ValueError:
            pass

    for ssrf_url in (
        "http://127.0.0.1:8000/health",
        "http://localhost:11434/api/tags",
        "http://ollama:11434/api/ps",
        "http://169.254.169.254/latest/meta-data/",
        "http://user:pass@example.com/",
        "file:///etc/passwd",
    ):
        for fn in (mcp_sec.validate_public_url_ssrf, lambda u: prevalidate_mcp_call("web_fetch", {"url": u})):
            try:
                fn(ssrf_url)
                raise AssertionError(f"SSRF was not blocked: {ssrf_url}")
            except (PermissionError, ValueError):
                pass

    rl = McpRateLimiter(max_calls=3, window_sec=60.0)
    rl.check_and_record("u1")
    rl.check_and_record("u1")
    rl.check_and_record("u1")
    try:
        rl.check_and_record("u1")
        raise AssertionError("Expected RateLimitExceeded on 4th call")
    except RateLimitExceeded:
        pass


def test_sidecars_and_coding_agents_manifest():
    async def _run():
        # Sidecar health must degrade gracefully when unreachable (never crash)
        with patch("services.sidecar_health._probe_first_reachable", new=AsyncMock(return_value=(None, None, "Offline"))):
            h = await collect_sidecar_health()
            assert set(h.keys()) == {"embeddings", "whisper", "kokoro", "mcp"}
            assert all(v["status"] == "offline" and v["available"] is False for v in h.values())

        with patch(
            "services.integration_templates.provider_manager.list_all_available_models",
            new=AsyncMock(return_value=[{"id": "qwen2.5-coder:7b", "provider": "ollama", "is_active": True}]),
        ):
            manifest = await build_coding_agents_manifest("http://localhost:8000/", api_key_preview="kult_live_demo123")
            assert manifest["default_model"] == "qwen2.5-coder:7b"
            agents = {a["id"]: a for a in manifest["agents"]}
            assert set(agents.keys()) == {"cursor", "claude-code", "gemini-cli", "codex-cli", "cline-continue"}
            # Validate Claude Code has NO /v1 suffix and valid JSON
            assert agents["claude-code"]["endpoint"] == "http://localhost:8000"
            for json_id in ("cursor", "claude-code", "cline-continue"):
                parsed = json.loads(agents[json_id]["config_snippet"])
                assert isinstance(parsed, dict)
                assert "kult_live_demo123" in agents[json_id]["agent_setup_prompt"]

    asyncio.run(_run())


if __name__ == "__main__":
    print("=" * 72)
    print("  KULTURA VRAM CO-RESIDENCY, SIDECARS, MCP & CODING AGENTS QA")
    print("=" * 72)
    test_vram_smart_coresidency_and_lru()
    print(" ✅ VRAM smart co-residency & LRU eviction passed")
    test_mutually_exclusive_provider_lifecycle()
    print(" ✅ Mutually-exclusive provider lifecycle (single active engine) passed")
    test_status_reconciliation_keeps_only_one_provider_online()
    print(" ✅ Startup/status reconciliation keeps only one provider online")
    test_provider_specific_engine_launch()
    print(" ✅ Provider-specific KoboldCpp vs llama.cpp engine launch identity passed")
    test_rag_magic_byte_validation_and_structured_chunks()
    print(" ✅ RAG magic-byte validation & structured chunking passed")
    test_mcp_security_hardening_and_rate_limit()
    print(" ✅ MCP AST math, path containment, SSRF & rate limit passed")
    test_sidecars_and_coding_agents_manifest()
    print(" ✅ Sidecar health fallback & dynamic coding-agents manifest passed")
    print("All hardening & VRAM checks passed.")
