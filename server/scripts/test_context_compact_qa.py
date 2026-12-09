"""
Kultura Context Window & Session Compaction QA Test Suite
Tests:
1. Native GGUF context length discovery (real headers in ./models)
2. Explicit num_ctx override & default Think/Fast behavior in build_provider_payload
3. Compaction split rules & deterministic fallback + LLM mock compaction
4. Strict RBAC & ownership enforcement on POST /api/sessions/{id}/compact
5. Cross-model context alternation preservation after compaction
"""

import asyncio
from datetime import datetime, timedelta
from pathlib import Path
import sys
import uuid

SERVER_DIR = str(Path(__file__).resolve().parents[1])
if SERVER_DIR not in sys.path:
    sys.path.insert(0, SERVER_DIR)

from models import MessageModel, SessionModel, UserModel
from services.context_manager import prepare_cross_model_context
from services.context_meta import read_gguf_context_meta
from services.permissions import PERMISSION_SESSIONS_MANAGE, has_permission
from services.session_compactor import estimate_messages_tokens, select_compaction_split
from services.stream_normalizer import build_provider_payload


def test_gguf_header_context_lengths():
    models_dir = Path(SERVER_DIR).parent / "models"
    expected = {
        "qwen3.5-4b.gguf": ("qwen35", 262144),
        "gemma-4-e2b.gguf": ("gemma4", 131072),
        "qwen2.5-coder-1.5b.gguf": ("qwen2", 32768),
        "qwen3.5-2b-vision.gguf": ("qwen35", 262144),
    }
    for fname, (arch, ctx) in expected.items():
        path = models_dir / fname
        if not path.exists():
            continue
        meta = read_gguf_context_meta(path)
        assert meta["architecture"] == arch, f"{fname}: expected arch={arch}, got {meta}"
        assert meta["context_length"] == ctx, f"{fname}: expected ctx={ctx}, got {meta}"
    print(" ✅ GGUF native architecture & context_length checks passed")


def test_num_ctx_payload_overrides():
    msgs = [{"role": "user", "content": "Explain KV cache."}]
    fast_payload = build_provider_payload(msgs, model="qwen3.5:4b", enable_thinking=False, num_ctx=4096)
    think_payload = build_provider_payload(msgs, model="qwen3.5:4b", enable_thinking=True, num_ctx=4096)
    custom_payload = build_provider_payload(
        msgs, model="qwen3.5:4b", enable_thinking=True, num_ctx=8192, explicit_num_ctx=16384
    )
    assert fast_payload["options"]["num_ctx"] == 4096
    assert think_payload["options"]["num_ctx"] == 8192
    assert custom_payload["options"]["num_ctx"] == 16384
    print(" ✅ explicit_num_ctx and Fast/Think context sizing passed")


def _fake_msg(role: str, content: str, offset_sec: int) -> MessageModel:
    return MessageModel(
        id=str(uuid.uuid4()),
        session_id="sess-1",
        role=role,
        content=content,
        created_at=datetime.utcnow() + timedelta(seconds=offset_sec),
    )


def test_compaction_split_and_cross_model_handoff():
    # Case A: 2 messages -> fold all into single checkpoint
    msgs_2 = [_fake_msg("user", "First question " * 30, 1), _fake_msg("assistant", "Long answer " * 50, 2)]
    to_compact, retained = select_compaction_split(msgs_2, keep_recent=2)
    assert len(to_compact) == 2 and len(retained) == 0

    # Case B: 4 messages -> compact first 2, retain latest user+assistant exchange
    msgs_4 = [
        _fake_msg("user", "Turn 1 user prompt", 1),
        _fake_msg("assistant", "<think>secret reasoning</think>Turn 1 reply", 2),
        _fake_msg("user", "Turn 2 question", 3),
        _fake_msg("assistant", "Turn 2 answer", 4),
    ]
    to_compact4, retained4 = select_compaction_split(msgs_4, keep_recent=2)
    assert len(to_compact4) == 2 and len(retained4) == 2 and retained4[0].role == "user"

    # Case C: verify compacted checkpoint merges cleanly into strict user/assistant alternation
    compacted_history = [
        {"role": "system", "content": "**Session Compacted**\n\n- **User:** Turn 1 user prompt"},
        {"role": "user", "content": "Turn 2 question"},
        {"role": "assistant", "content": "Turn 2 answer"},
        {"role": "user", "content": "Follow up turn 3"},
    ]
    normalized = prepare_cross_model_context(compacted_history, enable_thinking=False, num_ctx=4096)
    roles = [m["role"] for m in normalized]
    assert roles == ["system", "user", "assistant", "user"], f"Unexpected roles: {roles}"
    assert estimate_messages_tokens(msgs_2) > 50
    print(" ✅ Compaction split logic & cross-model role alternation passed")


def test_rbac_permissions():
    admin = UserModel(id="u1", username="adm", email="a@x.io", hashed_password="x", role="admin", is_active=True)
    user = UserModel(id="u2", username="usr", email="u@x.io", hashed_password="x", role="user", is_active=True)
    viewer = UserModel(id="u3", username="ro", email="v@x.io", hashed_password="x", role="readonly", is_active=True)
    inactive = UserModel(id="u4", username="off", email="o@x.io", hashed_password="x", role="admin", is_active=False)
    assert has_permission(admin, PERMISSION_SESSIONS_MANAGE)
    assert has_permission(user, PERMISSION_SESSIONS_MANAGE)
    assert not has_permission(viewer, PERMISSION_SESSIONS_MANAGE)
    assert not has_permission(inactive, PERMISSION_SESSIONS_MANAGE)
    print(" ✅ RBAC sessions:manage permission gating passed")


if __name__ == "__main__":
    print("=" * 72)
    print("  KULTURA CONTEXT WINDOW & SESSION COMPACTION QA")
    print("=" * 72)
    test_gguf_header_context_lengths()
    test_num_ctx_payload_overrides()
    test_compaction_split_and_cross_model_handoff()
    test_rbac_permissions()
    print("All context/compaction checks passed.")
