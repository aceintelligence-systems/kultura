import json
from models import MessageModel
from schemas.chat_schemas import MessageMetricsSchema, MessageResponse


def serialize_message(m: MessageModel) -> MessageResponse:
    """Serialize a database MessageModel and its optional metrics into MessageResponse."""
    attachments, sources = [], []
    if m.attachments_json:
        try:
            attachments = json.loads(m.attachments_json)
        except Exception:
            pass
    if m.sources_json:
        try:
            sources = json.loads(m.sources_json)
        except Exception:
            pass

    metric_schema = None
    if m.metrics:
        metric_schema = MessageMetricsSchema(
            provider=m.metrics.provider,
            model=m.metrics.model,
            prompt_tokens=m.metrics.prompt_tokens,
            thinking_tokens=m.metrics.thinking_tokens,
            completion_tokens=m.metrics.completion_tokens,
            tokens_per_sec=m.metrics.tokens_per_sec,
            ttft_ms=m.metrics.ttft_ms,
            total_duration_ms=m.metrics.total_duration_ms,
        )

    return MessageResponse(
        id=m.id,
        session_id=m.session_id,
        role=m.role,
        content=m.content,
        thinking_content=m.thinking_content,
        reasoning=m.reasoning or m.thinking_content,
        thinking_duration_ms=m.thinking_duration_ms,
        attachments=attachments,
        sources=sources,
        provider=m.provider or (m.metrics.provider if m.metrics else None),
        model=m.model or (m.metrics.model if m.metrics else None),
        metrics=metric_schema,
        created_at=m.created_at.isoformat(),
    )
