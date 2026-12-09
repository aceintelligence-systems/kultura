"""
Kultura Session Compactor Service
Condenses older conversation turns into a crisp structured context checkpoint,
reclaiming finite local KV-cache context window without losing critical facts.
"""

import asyncio
from datetime import datetime, timedelta
import logging
from typing import List, Optional, Tuple
from sqlalchemy import select, delete
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from models import MessageModel, MessageMetricsModel, SessionModel
from schemas.chat_schemas import CompactSessionResponse
from services.context_manager import strip_thinking_tags
from services.message_serializer import serialize_message
from services.providers import get_provider
from services.stream_normalizer import StreamNormalizer, build_provider_payload

logger = logging.getLogger("kultura.services.session_compactor")


def estimate_tokens(text: str) -> int:
    if not text:
        return 0
    return max(1, int(len(text) / 3.8))


def estimate_messages_tokens(msgs: List[MessageModel]) -> int:
    total = 0
    for m in msgs:
        clean = strip_thinking_tags(m.content or "") if m.role == "assistant" else (m.content or "")
        total += estimate_tokens(clean) + 6
    return total


def select_compaction_split(msgs: List[MessageModel], keep_recent: int = 2) -> Tuple[List[MessageModel], List[MessageModel]]:
    """Keep latest user+assistant exchange only when session has >= 4 messages; else fold all."""
    if keep_recent > 0 and len(msgs) >= 4:
        tail = msgs[-keep_recent:]
        if tail and tail[0].role == "user":
            return msgs[:-keep_recent], tail
        if msgs[-1].role == "user":
            return msgs[:-1], [msgs[-1]]
    return msgs, []


def _extractive_compact(msgs: List[MessageModel]) -> str:
    bullets: List[str] = []
    for m in msgs:
        clean = strip_thinking_tags(m.content or "") if m.role == "assistant" else (m.content or "")
        compact_line = " ".join(clean.split())
        if not compact_line:
            continue
        snippet = compact_line[:180] + ("..." if len(compact_line) > 180 else "")
        tag = "Context" if m.role == "system" else ("User" if m.role == "user" else "Assistant")
        bullets.append(f"- **{tag}:** {snippet}")
        if len(bullets) >= 8:
            break
    if len(msgs) > len(bullets):
        bullets.append(f"- *({len(msgs)} earlier messages condensed deterministically)*")
    return "\n".join(bullets) or "- Earlier session context condensed."


async def _summarize_via_llm(provider_name: str, model_name: str, to_compact: List[MessageModel]) -> Tuple[str, str]:
    transcript_lines: List[str] = []
    for m in to_compact:
        clean = strip_thinking_tags(m.content or "") if m.role == "assistant" else (m.content or "")
        if clean.strip():
            transcript_lines.append(f"[{m.role.upper()}]: {clean.strip()[:1200]}")

    transcript = "\n\n".join(transcript_lines)[-8000:]
    if not transcript.strip():
        return _extractive_compact(to_compact), "extractive"

    try:
        provider = get_provider(provider_name)
        if not await provider.check_health():
            return _extractive_compact(to_compact), "extractive"

        payload = build_provider_payload(
            messages=[{"role": "user", "content": f"Compact this conversation history:\n\n{transcript}"}],
            model=model_name,
            provider=provider_name,
            system_prompt=(
                "You compress chat history into a factual context-window checkpoint. "
                "Output concise Markdown bullets under: Goals, Key Facts & Code, Decisions & Constraints, Open Next Steps. "
                "Preserve exact symbols, filenames, metrics, and constraints. Never invent unstated facts."
            ),
            enable_thinking=False,
            reasoning_budget=0,
            temperature=0.2,
            max_tokens=450,
            num_ctx=4096,
            explicit_num_ctx=4096,
        )
        normalizer = StreamNormalizer(provider=provider_name, model=model_name)

        async def _collect():
            async for _evt, _data, _metrics in normalizer.normalize_stream(provider.chat_completion_stream(payload)):
                pass

        await asyncio.wait_for(_collect(), timeout=18.0)
        summary = "".join(normalizer.full_content).strip()
        if len(summary) >= 20 and "⚠️" not in summary:
            return summary, "llm"
    except Exception as e:
        logger.debug(f"LLM compaction fallback to extractive summary: {e}")

    return _extractive_compact(to_compact), "extractive"


async def compact_session_messages(
    db: AsyncSession,
    session_obj: SessionModel,
    provider_override: Optional[str] = None,
    model_override: Optional[str] = None,
    keep_recent: int = 2,
) -> CompactSessionResponse:
    stmt = (
        select(MessageModel)
        .options(selectinload(MessageModel.metrics))
        .where(MessageModel.session_id == session_obj.id)
        .order_by(MessageModel.created_at)
    )
    res = await db.execute(stmt)
    msgs = list(res.scalars().all())
    if len(msgs) < 2:
        raise ValueError("Session needs at least 2 messages before it can be compacted.")

    before_tokens = estimate_messages_tokens(msgs)
    target_provider = provider_override or session_obj.provider or "ollama"
    target_model = model_override or session_obj.model or "qwen3.5:4b"

    to_compact, retained = select_compaction_split(msgs, keep_recent=keep_recent)
    summary_body, method = await _summarize_via_llm(target_provider, target_model, to_compact)

    checkpoint_content = (
        f"**Session Compacted** · Condensed {len(to_compact)} earlier message"
        f"{'s' if len(to_compact) != 1 else ''} ({method})\n\n{summary_body}"
    )

    oldest_kept_ts = retained[0].created_at if retained else msgs[-1].created_at
    checkpoint_ts = oldest_kept_ts - timedelta(milliseconds=100) if retained else datetime.utcnow()

    ids_to_delete = [m.id for m in to_compact]
    await db.execute(delete(MessageModel).where(MessageModel.id.in_(ids_to_delete)))

    checkpoint_msg = MessageModel(
        session_id=session_obj.id,
        role="system",
        content=checkpoint_content,
        provider=target_provider,
        model=target_model,
        created_at=checkpoint_ts,
    )
    db.add(checkpoint_msg)
    await db.flush()

    db.add(
        MessageMetricsModel(
            message_id=checkpoint_msg.id,
            provider=target_provider,
            model=target_model,
            prompt_tokens=0,
            thinking_tokens=0,
            completion_tokens=estimate_tokens(checkpoint_content),
            tokens_per_sec=0.0,
            ttft_ms=0.0,
            total_duration_ms=0.0,
        )
    )
    session_obj.updated_at = datetime.utcnow()
    await db.commit()

    refreshed = list((await db.execute(stmt)).scalars().all())
    after_tokens = estimate_messages_tokens(refreshed)
    return CompactSessionResponse(
        session_id=session_obj.id,
        before_messages=len(msgs),
        after_messages=len(refreshed),
        before_tokens=before_tokens,
        after_tokens=after_tokens,
        saved_tokens=max(0, before_tokens - after_tokens),
        method=method,
        summary=checkpoint_content,
        messages=[serialize_message(m) for m in refreshed],
    )
