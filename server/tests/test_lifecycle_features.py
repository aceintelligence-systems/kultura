"""
Tests for Kultura model lifecycle architecture:
- Formal model state machine + SSE subscription + DB persistence
- Per-provider inference slot queue, queue positions, backpressure & cancellation
- OOM classification and quant/CPU-offload fallback ladder
- Base/instruct auto-resolution for OpenAI-compatible requests
- 5-point model health probe and state/queue/health endpoints
"""

import asyncio
import json
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from httpx import ASGITransport, AsyncClient

from conftest import run_async
from models import UserModel
from schemas.provider_schemas import ModelInfo, VramStatus, LoadedModelEntry
from services.model_health import probe_model_health
from services.model_state import (
    InvalidModelStateTransition,
    ModelState,
    ModelStateTracker,
)
from services.oom_fallback import (
    classify_inference_error,
    format_oom_message,
    is_oom_error,
    plan_oom_fallbacks,
)
from services.slot_manager import (
    QueueRequestCancelled,
    SlotManager,
    acquire_with_updates,
    queue_message,
)


# --------------------------------------------------------------------------- state machine
def test_model_state_machine_transitions_and_eviction():
    tracker = ModelStateTracker()
    assert tracker.get_state("llamacpp", "m1") == ModelState.ABSENT

    tracker.transition("llamacpp", "m1", ModelState.ON_DISK, message="on disk")
    tracker.mark_loading("llamacpp", "m1", progress=55, message="loading")
    tracker.mark_warming_up("llamacpp", "m1", message="warmup")
    rec = tracker.mark_ready("llamacpp", "m1", message="ready")
    assert rec["state"] == "READY"
    assert rec["progress"] == 100
    assert tracker.is_ready("llamacpp", "m1") is True

    with pytest.raises(InvalidModelStateTransition):
        tracker.transition("llamacpp", "m1", ModelState.DOWNLOADING)

    tracker.mark_idle("llamacpp", "m1")
    assert tracker.get_state("llamacpp", "m1") == ModelState.IDLE

    tracker.mark_evicted("llamacpp", "m1", message="lru")
    assert tracker.get_state("llamacpp", "m1") == ModelState.EVICTED
    assert tracker.is_ready("llamacpp", "m1") is False


def test_model_state_request_progress_and_sse_events():
    async def _run():
        tracker = ModelStateTracker()
        tracker.sync_on_disk("ollama", ["qwen3:4b", "llama3:8b"])
        assert tracker.get_state("ollama", "qwen3:4b") == ModelState.ON_DISK

        sub = tracker.subscribe("ollama", "qwen3:4b", include_initial=False)
        next_evt = asyncio.create_task(anext(sub))
        await asyncio.sleep(0)
        tracker.mark_loading("ollama", "qwen3:4b", progress=70, message="loading weights")
        evt = await asyncio.wait_for(next_evt, timeout=1.0)
        assert evt["event"] == "model_state"
        assert evt["provider"] == "ollama"
        assert evt["model"] == "qwen3:4b"
        assert evt["state"] == "LOADING"
        assert evt["progress"] == 70
        await sub.aclose()

        tracker.evict_all("all evicted")
        assert tracker.get_state("ollama", "qwen3:4b") == ModelState.EVICTED
        assert tracker.get_state("ollama", "llama3:8b") == ModelState.EVICTED

    run_async(_run())


def test_model_state_persistence_roundtrip():
    async def _run():
        from sqlalchemy import delete, select
        from database import async_session_factory
        from models import ModelStateModel

        provider, model = "testprov", "persist-model"
        try:
            async with async_session_factory() as db:
                await db.execute(
                    delete(ModelStateModel).where(
                        ModelStateModel.provider == provider,
                        ModelStateModel.model == model,
                    )
                )
                await db.commit()

            tracker = ModelStateTracker()
            await tracker.hydrate_from_db()
            tracker.mark_loading(provider, model, progress=40, message="loading")
            tracker.mark_ready(provider, model, message="ready", vram_bytes=1234)
            for _ in range(50):
                async with async_session_factory() as db:
                    res = await db.execute(
                        select(ModelStateModel).where(
                            ModelStateModel.provider == provider,
                            ModelStateModel.model == model,
                        )
                    )
                    row = res.scalar_one_or_none()
                if row is not None and row.state == "READY":
                    break
                await asyncio.sleep(0.05)
            assert row is not None
            assert row.state == "READY"
            assert row.progress == 100
            assert row.vram_bytes == 1234

            restored = ModelStateTracker()
            await restored.hydrate_from_db()
            rec = restored.get_record(provider, model)
            assert rec is not None
            assert rec["state"] == "READY"
            assert restored.is_ready(provider, model)

            async with async_session_factory() as db:
                await db.execute(
                    delete(ModelStateModel).where(
                        ModelStateModel.provider == provider,
                        ModelStateModel.model == model,
                    )
                )
                await db.commit()
        finally:
            async with async_session_factory() as db:
                await db.execute(
                    delete(ModelStateModel).where(
                        ModelStateModel.provider == provider,
                        ModelStateModel.model == model,
                    )
                )
                await db.commit()

    run_async(_run())


# --------------------------------------------------------------------------- slot manager
def test_slot_manager_fifo_queue_backpressure_and_release():
    async def _run():
        mgr = SlotManager(limit=1)
        first = await mgr.acquire("llamacpp", "model-a")
        assert mgr.get_status("llamacpp")["active_count"] == 1
        assert mgr.get_status("llamacpp")["waiting_count"] == 0

        queued_calls = []
        second_task = asyncio.create_task(
            mgr.acquire(
                "llamacpp",
                "model-b",
                on_queued=lambda pos, total: queued_calls.append((pos, total)),
            )
        )
        await asyncio.sleep(0)
        status = mgr.get_status("llamacpp")
        assert status["waiting_count"] == 1
        assert status["waiting"][0]["position"] == 1
        assert status["waiting"][0]["message"] == "1st in queue"
        assert queued_calls == [(1, 1)]
        assert queue_message(3, 4) == "3rd in queue (4 waiting)"
        assert queue_message(2) == "2nd in queue"

        # A queued request can be explicitly cancelled without taking a slot.
        cancelled_id = status["waiting"][0]["id"]
        assert await mgr.cancel_waiter(cancelled_id) is True
        with pytest.raises(QueueRequestCancelled):
            await second_task

        # Actually queue another and confirm promotion on release.
        served = []
        third_task = asyncio.create_task(
            mgr.acquire(
                "llamacpp",
                "model-c",
                on_queued=lambda pos, total: served.append((pos, total)),
            )
        )
        await asyncio.sleep(0)
        assert mgr.get_status("llamacpp")["waiting_count"] == 1
        await mgr.release(first)
        third = await asyncio.wait_for(third_task, timeout=1.0)
        assert third.state == "active"
        assert mgr.get_status("llamacpp")["active_count"] == 1
        await mgr.release(third)
        assert mgr.get_status("llamacpp")["active_count"] == 0
        assert mgr.get_status("llamacpp")["waiting_count"] == 0

    run_async(_run())


def test_acquire_with_updates_emits_queue_and_cleans_up_on_cancel():
    async def _run():
        mgr = SlotManager(limit=1)
        held = await mgr.acquire("ollama", "holder")

        gen = acquire_with_updates(mgr, "ollama", "waiter")
        kind, payload = await asyncio.wait_for(anext(gen), timeout=1.0)
        assert kind == "queued"
        assert payload["queue_position"] == 1
        assert payload["message"] == "1st in queue"

        pending = asyncio.create_task(anext(gen))
        await asyncio.sleep(0)
        pending.cancel()
        with pytest.raises(asyncio.CancelledError):
            await pending
        assert mgr.get_status("ollama")["waiting_count"] == 0

        await mgr.release(held)
        assert mgr.get_status("ollama")["active_count"] == 0

        # Once the acquired lease is handed off, closing the generator must not
        # release a slot now owned by the consumer.
        gen2 = acquire_with_updates(mgr, "ollama", "direct")
        kind2, lease2 = await asyncio.wait_for(anext(gen2), timeout=1.0)
        assert kind2 == "acquired"
        assert lease2.state == "active"
        await gen2.aclose()
        assert mgr.get_status("ollama")["active_count"] == 1
        await mgr.release(lease2)
        assert mgr.get_status("ollama")["active_count"] == 0

    run_async(_run())


# --------------------------------------------------------------------------- OOM ladder
def test_oom_classification_and_fallback_ladder():
    assert is_oom_error("CUDA error: out of memory")
    assert is_oom_error("ggml_backend_cuda_buffer_type_alloc_buffer: failed to allocate")
    assert is_oom_error("CUDA_ERROR_OUT_OF_MEMORY")
    assert not is_oom_error("room temperature exceeded")
    assert not is_oom_error("connection refused")
    assert classify_inference_error("cuda out of memory") == "gpu_oom"
    assert classify_inference_error("timeout") is None

    catalog = [
        "qwen3-4b-q4_k_m.gguf",
        "qwen3-4b-q4_0.gguf",
        "qwen3-4b-q3_k_m.gguf",
        "qwen3-8b-q4_k_m.gguf",
    ]
    plan = plan_oom_fallbacks("qwen3-4b-q4_k_m.gguf", catalog)
    switch_steps = [s for s in plan if s["action"] == "switch_quant"]
    assert [s["quant"] for s in switch_steps] == ["q4_0", "q3_k_m"]
    assert all(s["model"].startswith("qwen3-4b-") for s in switch_steps)
    assert plan[-1]["action"] == "cpu_offload"
    assert plan[-1]["gpu_layers"] == 0

    msg = format_oom_message("llama.cpp", "qwen3-4b-q4_k_m.gguf", catalog)
    assert "GPU Out of Memory" in msg
    assert "CPU offload (gpu_layers=0)" in msg
    assert "q4_k_m" in msg and "q3_k_m" in msg


# --------------------------------------------------------------------------- model auto-resolution
def test_base_to_instruct_auto_resolution():
    async def _run():
        from routers.openai_compat import resolve_provider_for_request

        models = [
            ModelInfo(
                id="qwen2.5-0.5b.gguf",
                name="qwen2.5-0.5b.gguf",
                provider="llamacpp",
                is_base_model=True,
                has_chat_template=False,
            ),
            ModelInfo(
                id="qwen2.5-0.5b-instruct-q4_0.gguf",
                name="qwen2.5-0.5b-instruct-q4_0.gguf",
                provider="llamacpp",
                is_base_model=False,
                has_chat_template=True,
            ),
            ModelInfo(
                id="qwen2.5-0.5b-instruct-q4_k_m.gguf",
                name="qwen2.5-0.5b-instruct-q4_k_m.gguf",
                provider="llamacpp",
                is_base_model=False,
                has_chat_template=True,
            ),
        ]
        fake_provider = SimpleNamespace(list_models=AsyncMock(return_value=models))

        with patch("routers.openai_compat.get_provider", return_value=fake_provider):
            provider_name, provider, matched = await resolve_provider_for_request(
                "llamacpp", "qwen2.5-0.5b.gguf"
            )
            assert provider_name == "llamacpp"
            assert provider is fake_provider
            assert matched is not None
            assert matched.id == "qwen2.5-0.5b-instruct-q4_k_m.gguf"

        # Quant preference when the requested name includes a quant tag.
        with patch("routers.openai_compat.get_provider", return_value=fake_provider):
            _, _, matched_q = await resolve_provider_for_request(
                "llamacpp", "qwen2.5-0.5b-q4_0.gguf"
            )
            assert matched_q is not None
            assert matched_q.id == "qwen2.5-0.5b-instruct-q4_0.gguf"

    run_async(_run())


# --------------------------------------------------------------------------- health probe
def test_five_point_model_health_probe():
    async def _run():
        model = ModelInfo(
            id="qwen2.5-0.5b-instruct.gguf",
            name="qwen2.5-0.5b-instruct.gguf",
            provider="llamacpp",
            is_active=True,
            has_chat_template=True,
            is_base_model=False,
        )

        class FakeProvider:
            display_name = "llama.cpp"
            is_container = False

            async def list_models(self):
                return [model]

            async def check_health(self):
                return True

            def chat_completion_stream(self, payload):
                async def gen():
                    yield 'data: {"choices":[{"delta":{"content":"OK"}}]}\n\n'

                return gen()

        vram = VramStatus(
            gpu_name="Test GPU",
            total_mb=4096.0,
            used_mb=1200.0,
            free_mb=2896.0,
            active_provider="llamacpp",
            active_model=model.id,
            loaded_models=[
                LoadedModelEntry(provider="llamacpp", model=model.id, vram_mb=1200.0, loaded_at=1.0)
            ],
        )
        fake_tracker = MagicMock()
        fake_tracker.get_state.return_value = ModelState.READY

        with patch("services.model_health.get_provider", return_value=FakeProvider()), patch(
            "services.model_health.model_state_tracker", fake_tracker
        ), patch(
            "services.orchestrator.orchestrator.get_vram_status", AsyncMock(return_value=vram)
        ):
            result = await probe_model_health("llamacpp", model.id, run_smoke=True)
        assert result["score"] == "5/5"
        assert result["healthy"] is True
        assert [c["id"] for c in result["checks"]] == [
            "process_alive",
            "model_ready",
            "vram_within_budget",
            "chat_template_resolves",
            "smoke_test_5_tokens",
        ]
        assert all(c["passed"] for c in result["checks"])

        # Base model fails the chat-template check and reports actionable 5-point output.
        base_model = ModelInfo(
            id="qwen2.5-0.5b-base.gguf",
            name="qwen2.5-0.5b-base.gguf",
            provider="llamacpp",
            is_active=True,
            has_chat_template=False,
            is_base_model=True,
        )

        class BaseProvider(FakeProvider):
            async def list_models(self):
                return [base_model]

        with patch("services.model_health.get_provider", return_value=BaseProvider()), patch(
            "services.model_health.model_state_tracker", fake_tracker
        ), patch(
            "services.orchestrator.orchestrator.get_vram_status", AsyncMock(return_value=vram)
        ):
            bad = await probe_model_health("llamacpp", base_model.id, run_smoke=False)
        checks = {c["id"]: c for c in bad["checks"]}
        assert checks["chat_template_resolves"]["passed"] is False
        assert checks["smoke_test_5_tokens"]["skipped"] is True
        assert bad["total"] == 4
        assert bad["healthy"] is False

    run_async(_run())


def test_ollama_inspect_model_show_and_ps_verification():
    async def _run():
        from services.providers.ollama_provider import OllamaProvider, _ollama_name_matches

        assert _ollama_name_matches("qwen3.5:4b", "qwen3.5:4b")
        assert _ollama_name_matches("qwen3.5", "qwen3.5:latest")
        assert not _ollama_name_matches("llama3:8b", "qwen3.5:4b")

        class FakeResp:
            def __init__(self, status_code, data):
                self.status_code = status_code
                self._data = data
                self.text = json.dumps(data)

            def json(self):
                return self._data

        state = {"ps_models": [], "show_calls": 0, "ps_calls": 0}

        class FakeClient:
            def __init__(self, *args, **kwargs):
                pass

            async def __aenter__(self):
                return self

            async def __aexit__(self, *args):
                return False

            async def post(self, url, json=None):
                assert url.endswith("/api/show")
                state["show_calls"] += 1
                return FakeResp(200, {"template": "{{ .Prompt }}", "capabilities": ["completion"]})

            async def get(self, url):
                assert url.endswith("/api/ps")
                state["ps_calls"] += 1
                return FakeResp(200, {"models": state["ps_models"]})

        provider = OllamaProvider()
        with patch.object(
            provider, "_resolve_url", AsyncMock(return_value="http://ollama:11434")
        ), patch(
            "services.providers.ollama_provider.httpx.AsyncClient",
            lambda *args, **kwargs: FakeClient(),
        ):
            not_loaded = await provider.inspect_model("qwen3.5:4b")
            assert not_loaded["available"] is True
            assert not_loaded["exists"] is True
            assert not_loaded["resident"] is False
            assert not_loaded["has_chat_template"] is True
            assert "not resident" in not_loaded["detail"]

            state["ps_models"] = [
                {"name": "qwen3.5:latest", "size_vram": 2 * 1024 * 1024 * 1024}
            ]
            loaded = await provider.inspect_model("qwen3.5")
            assert loaded["resident"] is True
            assert loaded["vram_mb"] == 2048.0
            assert "resident in /api/ps" in loaded["detail"]

    run_async(_run())


def test_health_probe_requires_engine_model_residency():
    async def _run():
        model = ModelInfo(
            id="qwen3.5:4b",
            name="qwen3.5:4b",
            provider="ollama",
            is_active=True,
            has_chat_template=True,
            is_base_model=False,
        )

        class EngineProvider:
            display_name = "Ollama"
            is_container = False
            inspection = {
                "available": True,
                "exists": True,
                "resident": False,
                "has_chat_template": True,
                "detail": "/api/show OK but model is not resident in /api/ps",
            }

            async def list_models(self):
                return [model]

            async def check_health(self):
                return True

            async def inspect_model(self, name):
                return dict(self.inspection)

            def chat_completion_stream(self, payload):
                async def gen():
                    yield 'data: {"choices":[{"delta":{"content":"OK"}}]}\n\n'

                return gen()

        provider = EngineProvider()
        vram = VramStatus(
            gpu_name="Test GPU",
            total_mb=4096.0,
            used_mb=0.0,
            free_mb=4096.0,
            active_provider="ollama",
            active_model=model.id,
            loaded_models=[],
        )
        with patch("services.model_health.get_provider", return_value=provider), patch(
            "services.orchestrator.orchestrator.get_vram_status", AsyncMock(return_value=vram)
        ), patch(
            "services.vram_manager.vram_manager.estimate_model_vram_mb",
            AsyncMock(return_value=1200.0),
        ):
            not_ready = await probe_model_health("ollama", model.id, run_smoke=True)
            checks = {c["id"]: c for c in not_ready["checks"]}
            assert checks["model_ready"]["passed"] is False
            assert "/api/ps" in checks["model_ready"]["detail"]
            assert checks["smoke_test_5_tokens"]["passed"] is False
            assert not_ready["score"] == "3/5"

            provider.inspection = {
                "available": True,
                "exists": True,
                "resident": True,
                "has_chat_template": True,
                "detail": "/api/show OK; resident in /api/ps (1200 MB VRAM)",
            }
            fast = await probe_model_health("ollama", model.id, run_smoke=False)
            assert fast["score"] == "4/4"
            assert fast["healthy"] is True
            smoke = next(c for c in fast["checks"] if c["id"] == "smoke_test_5_tokens")
            assert smoke["skipped"] is True
            assert smoke["passed"] is False

            ready = await probe_model_health("ollama", model.id, run_smoke=True)
            assert ready["score"] == "5/5"
            assert ready["healthy"] is True

    run_async(_run())


# --------------------------------------------------------------------------- endpoints
def test_model_state_queue_and_health_endpoints():
    async def _run():
        from main import app
        from services import auth as auth_module
        from services.model_state import model_state_tracker

        user = UserModel(
            id="test-user-id",
            username="tester",
            email="tester@example.com",
            hashed_password="x",
            role="admin",
            is_active=True,
        )

        async def _fake_user():
            return user

        app.dependency_overrides[auth_module.get_current_user] = _fake_user
        try:
            model_state_tracker.sync_on_disk("llamacpp", ["qwen2.5-0.5b-instruct.gguf"])
            transport = ASGITransport(app=app)
            async with AsyncClient(transport=transport, base_url="http://test") as client:
                res = await client.get("/api/models/state?provider=llamacpp")
                assert res.status_code == 200
                body = res.json()
                assert body["total"] >= 1
                assert any(m["model"] == "qwen2.5-0.5b-instruct.gguf" for m in body["models"])

                res_q = await client.get("/api/models/queue")
                assert res_q.status_code == 200
                q_body = res_q.json()
                assert "active_count" in q_body and "waiting_count" in q_body

                fake_health = {"provider": "llamacpp", "healthy": True, "score": "5/5"}
                with patch(
                    "services.model_health.probe_model_health", AsyncMock(return_value=fake_health)
                ):
                    res_h = await client.get(
                        "/api/providers/llamacpp/models/qwen2.5-0.5b-instruct.gguf/health"
                    )
                    assert res_h.status_code == 200
                    assert res_h.json()["score"] == "5/5"
        finally:
            app.dependency_overrides.pop(auth_module.get_current_user, None)
            model_state_tracker.mark_evicted("llamacpp", "qwen2.5-0.5b-instruct.gguf")

    run_async(_run())
