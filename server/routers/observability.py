import logging
import math
import time
from datetime import datetime, timedelta
from typing import Dict, List, Optional, Any
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy import func, select, desc
from sqlalchemy.ext.asyncio import AsyncSession

from sqlalchemy import text

from config import settings
from constants import (
    SLO_LATENCY_SECONDS,
    SLO_LATENCY_MS,
    COST_PER_1K_PROMPT_TOKENS_USD,
    COST_PER_1K_COMPLETION_TOKENS_USD,
    STATUS_OK,
    STATUS_ERROR,
    STATUS_TIMEOUT,
    INTENT_RAG,
    INTENT_SEARCH_GROUNDED,
    WINDOW_1_HOUR,
    WINDOW_24_HOURS,
    WINDOW_7_DAYS,
)
from database import get_db
from models import UserModel, RequestTraceModel, ApiKeyModel, SessionModel
from services.auth import require_admin

logger = logging.getLogger("kultura.routers.observability")
router = APIRouter(prefix="/api/observability", tags=["observability"])


def calculate_percentile(values: List[float], percentile: float) -> float:
    """Calculates percentile in milliseconds from sorted values."""
    if not values:
        return 0.0
    k = (len(values) - 1) * (percentile / 100.0)
    f = math.floor(k)
    c = math.ceil(k)
    if f == c:
        return values[int(k)]
    d0 = values[int(f)] * (c - k)
    d1 = values[int(c)] * (k - f)
    return d0 + d1


@router.get("/overview")
async def get_observability_overview(
    window: str = Query("60m", pattern="^(60m|24h|7d)$"),
    admin: UserModel = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """
    Computes real-time telemetry metrics matching the Chatbot Observability Dashboard:
    - Requests count & change %
    - Request rate (req/s) & peak rate
    - p95 latency vs SLO target (< 3.0s)
    - Error rate % and failed count
    - Total Tokens (Input vs Output)
    - Equivalent LLM cloud spend
    - Time-series charts for Request Traffic and Latency (p50 / p95 / SLO)
    - Service health statuses
    """
    now = datetime.utcnow()
    if window == "60m":
        duration = timedelta(minutes=60)
        bucket_count = 12  # 5-minute buckets
    elif window == "24h":
        duration = timedelta(hours=24)
        bucket_count = 24  # 1-hour buckets
    else:  # 7d
        duration = timedelta(days=7)
        bucket_count = 14  # 12-hour buckets

    window_start = now - duration
    prev_window_start = window_start - duration

    # 1. Current Window Traces
    stmt = (
        select(RequestTraceModel)
        .where(RequestTraceModel.created_at >= window_start)
        .order_by(RequestTraceModel.created_at.asc())
    )
    res = await db.execute(stmt)
    traces = res.scalars().all()

    # 2. Previous Window Traces (for trend %)
    prev_stmt = (
        select(func.count(RequestTraceModel.id))
        .where(
            RequestTraceModel.created_at >= prev_window_start,
            RequestTraceModel.created_at < window_start,
        )
    )
    prev_count = (await db.execute(prev_stmt)).scalar() or 0

    # 3. Aggregations
    total_requests = len(traces)
    requests_change_pct = 0.0
    if prev_count > 0:
        requests_change_pct = round(((total_requests - prev_count) / prev_count) * 100, 1)

    window_seconds = duration.total_seconds()
    request_rate = round(total_requests / window_seconds, 2) if window_seconds > 0 else 0.0

    # Latencies in seconds
    latencies_sec = sorted([t.latency_ms / 1000.0 for t in traces if t.latency_ms > 0])
    p95_latency = round(calculate_percentile(latencies_sec, 95.0), 2)
    p50_latency = round(calculate_percentile(latencies_sec, 50.0), 2)

    # Errors
    failed_traces = [t for t in traces if t.status in (STATUS_ERROR, STATUS_TIMEOUT)]
    error_rate = round((len(failed_traces) / total_requests * 100), 2) if total_requests > 0 else 0.0

    # Tokens & Cost
    input_tokens = sum(t.prompt_tokens for t in traces)
    output_tokens = sum(t.completion_tokens + t.thinking_tokens for t in traces)
    total_tokens = input_tokens + output_tokens

    # LLM spend calculated via cloud API equivalency
    llm_spend_usd = round(
        (input_tokens / 1000.0 * COST_PER_1K_PROMPT_TOKENS_USD) +
        (output_tokens / 1000.0 * COST_PER_1K_COMPLETION_TOKENS_USD),
        2
    )

    # 4. Time-series Bucketing for Charts (real per-bucket latency and errors)
    bucket_duration = duration / bucket_count
    traffic_series = []
    latency_series = []
    peak_rate = request_rate
    error_counts_by_bucket: List[int] = []

    for i in range(bucket_count):
        b_start = window_start + (bucket_duration * i)
        b_end = b_start + bucket_duration
        b_traces = [t for t in traces if b_start <= t.created_at < b_end]

        b_count = len(b_traces)
        b_rate = round(b_count / bucket_duration.total_seconds(), 2)
        if b_rate > peak_rate:
            peak_rate = b_rate

        b_failed = sum(1 for t in b_traces if t.status in (STATUS_ERROR, STATUS_TIMEOUT))
        b_error_rate = round((b_failed / b_count) * 100, 2) if b_count > 0 else 0.0

        b_lats = sorted([t.latency_ms / 1000.0 for t in b_traces if t.latency_ms > 0])
        b_p50 = round(calculate_percentile(b_lats, 50.0), 2)
        b_p95 = round(calculate_percentile(b_lats, 95.0), 2)

        time_label = b_start.strftime("%H:%M" if window != "7d" else "%b %d")

        traffic_series.append({
            "time": time_label,
            "requests": b_count,
            "rate": b_rate,
            "errors": b_failed,
            "error_rate": b_error_rate,
        })
        latency_series.append({
            "time": time_label,
            "p50": b_p50,
            "p95": b_p95,
            "slo": SLO_LATENCY_SECONDS,
        })
        error_counts_by_bucket.append(b_failed)

    # Sparklines (last 8 real buckets)
    sparkline_requests = [item["requests"] for item in traffic_series[-8:]]
    sparkline_rate = [item["rate"] for item in traffic_series[-8:]]
    sparkline_p95 = [item["p95"] for item in latency_series[-8:]]
    sparkline_errors = error_counts_by_bucket[-8:]

    # 5. Service Health Status Table — derived from live measurements and traces
    async def _measure_ms(sql_statement: str) -> float:
        started = time.perf_counter()
        try:
            await db.execute(text(sql_statement))
            return round((time.perf_counter() - started) * 1000.0, 1)
        except Exception as exc:
            logger.warning(f"Observability probe failed for '{sql_statement}': {exc}")
            return -1.0

    db_ping_ms = await _measure_ms("SELECT 1")
    identity_probe_ms = await _measure_ms("SELECT count(*) FROM users")

    orchestrator_probe_ms = 0.0
    try:
        from services.orchestrator import orchestrator
        started = time.perf_counter()
        await orchestrator.get_vram_status()
        orchestrator_probe_ms = round((time.perf_counter() - started) * 1000.0, 1)
    except Exception as exc:
        logger.debug(f"Orchestrator health probe failed: {exc}")

    engine_p95_ms = round(p95_latency * 1000.0, 1)
    retrieval_traces = [t for t in traces if t.intent in (INTENT_RAG, INTENT_SEARCH_GROUNDED)]
    retrieval_latencies_ms = sorted(float(t.latency_ms) for t in retrieval_traces if t.latency_ms > 0)
    retrieval_p95_ms = round(calculate_percentile(retrieval_latencies_ms, 95.0), 1) if retrieval_latencies_ms else 0.0
    retrieval_failed = sum(1 for t in retrieval_traces if t.status in (STATUS_ERROR, STATUS_TIMEOUT))
    no_result_rate_pct = (
        round((retrieval_failed / len(retrieval_traces)) * 100.0, 2) if retrieval_traces else 0.0
    )

    def _latency_status(p95_ms: float, threshold_ms: float = SLO_LATENCY_MS) -> tuple[str, str]:
        if p95_ms < 0:
            return "Degraded", "red"
        if p95_ms == 0:
            return "No traffic", "emerald"
        if p95_ms > threshold_ms:
            return "Latency watch", "amber"
        return "Healthy", "emerald"

    identity_status, identity_badge = _latency_status(identity_probe_ms)
    orchestrator_status, orchestrator_badge = _latency_status(orchestrator_probe_ms)
    engine_status, engine_badge = _latency_status(engine_p95_ms)
    db_status, db_badge = _latency_status(db_ping_ms)
    retrieval_status, retrieval_badge = _latency_status(retrieval_p95_ms)

    service_health = [
        {
            "name": "API Gateway + Identity",
            "p95_ms": identity_probe_ms,
            "status": identity_status,
            "badge": identity_badge,
        },
        {
            "name": "Chatbot backend & Orchestrator",
            "p95_ms": orchestrator_probe_ms,
            "status": orchestrator_status,
            "badge": orchestrator_badge,
        },
        {
            "name": "Local LLM Inference Engine",
            "p95_ms": engine_p95_ms,
            "status": engine_status,
            "badge": engine_badge,
        },
        {
            "name": "Strict PostgreSQL Database",
            "p95_ms": db_ping_ms,
            "status": db_status,
            "badge": db_badge,
        },
        {
            "name": "RAG Retrieval & Web Search",
            "p95_ms": retrieval_p95_ms,
            "status": retrieval_status,
            "badge": retrieval_badge,
        },
    ]

    # 6. Retrieval Quality Metrics (computed from real retrieval traces + config)
    retrieval_quality = {
        "no_result_rate_pct": no_result_rate_pct,
        "top_k": settings.RAG_TOP_K,
        "p95_retrieval_ms": retrieval_p95_ms,
        "retrieval_requests": len(retrieval_traces),
    }

    return {
        "summary": {
            "requests": total_requests,
            "requests_change_pct": requests_change_pct,
            "request_rate": request_rate,
            "peak_rate": round(peak_rate, 2),
            "p95_latency_s": p95_latency,
            "slo_target_s": SLO_LATENCY_SECONDS,
            "error_rate_pct": error_rate,
            "failed_requests": len(failed_traces),
            "total_tokens": total_tokens,
            "input_tokens": input_tokens,
            "output_tokens": output_tokens,
            "llm_spend_usd": llm_spend_usd,
        },
        "sparklines": {
            "requests": sparkline_requests,
            "rate": sparkline_rate,
            "p95": sparkline_p95,
            "errors": sparkline_errors,
        },
        "charts": {
            "traffic": traffic_series,
            "latency": latency_series,
        },
        "service_health": service_health,
        "retrieval_quality": retrieval_quality,
    }


@router.get("/traces")
async def get_recent_traces(
    limit: int = Query(25, ge=5, le=100),
    intent: Optional[str] = Query(None),
    status_filter: Optional[str] = Query(None),
    admin: UserModel = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """Admin only: Fetches the most recent request traces with metadata."""
    stmt = select(RequestTraceModel).order_by(desc(RequestTraceModel.created_at))
    if intent:
        stmt = stmt.where(RequestTraceModel.intent == intent)
    if status_filter:
        stmt = stmt.where(RequestTraceModel.status == status_filter)
    stmt = stmt.limit(limit)

    res = await db.execute(stmt)
    traces = res.scalars().all()

    return [
        {
            "id": t.id,
            "trace_id": t.trace_id,
            "user_id": t.user_id,
            "provider": t.provider,
            "model": t.model,
            "intent": t.intent,
            "status": t.status,
            "latency_s": round(t.latency_ms / 1000.0, 2),
            "ttft_ms": round(t.ttft_ms, 1),
            "tokens": t.total_tokens,
            "prompt_tokens": t.prompt_tokens,
            "completion_tokens": t.completion_tokens,
            "thinking_tokens": t.thinking_tokens,
            "cost_usd": round(t.estimated_cost_usd, 4),
            "error_message": t.error_message,
            "created_at": t.created_at.isoformat(),
        }
        for t in traces
    ]


@router.get("/user-stats")
async def get_per_user_observability(
    admin: UserModel = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """
    Admin only: Returns detailed per-user metrics:
    - User identity & role
    - Active status
    - Total requests & tokens consumed
    - Active API keys count
    - Total chat sessions count
    """
    users_stmt = select(UserModel).order_by(desc(UserModel.created_at))
    users_res = await db.execute(users_stmt)
    users = users_res.scalars().all()

    results = []
    for u in users:
        # Aggregated traces
        trace_stmt = select(
            func.count(RequestTraceModel.id).label("requests"),
            func.coalesce(func.sum(RequestTraceModel.total_tokens), 0).label("tokens"),
            func.coalesce(func.sum(RequestTraceModel.prompt_tokens), 0).label("prompt_tokens"),
            func.coalesce(func.sum(RequestTraceModel.completion_tokens), 0).label("completion_tokens"),
            func.coalesce(func.sum(RequestTraceModel.thinking_tokens), 0).label("thinking_tokens"),
            func.coalesce(func.avg(RequestTraceModel.latency_ms), 0).label("avg_latency"),
        ).where(RequestTraceModel.user_id == u.id)
        trace_res = await db.execute(trace_stmt)
        trace_data = trace_res.one()

        # Session count
        sess_stmt = select(func.count(SessionModel.id)).where(SessionModel.user_id == u.id)
        sess_count = (await db.execute(sess_stmt)).scalar() or 0

        # API key count
        key_stmt = select(func.count(ApiKeyModel.id)).where(ApiKeyModel.user_id == u.id, ApiKeyModel.is_active == True)
        key_count = (await db.execute(key_stmt)).scalar() or 0

        results.append({
            "user_id": u.id,
            "username": u.username,
            "email": u.email,
            "role": u.role,
            "is_active": u.is_active,
            "designation": u.designation or "Developer",
            "requests_count": int(trace_data.requests or 0),
            "total_tokens": int(trace_data.tokens or 0),
            "prompt_tokens": int(trace_data.prompt_tokens or 0),
            "completion_tokens": int((trace_data.completion_tokens or 0) + (trace_data.thinking_tokens or 0)),
            "active_keys_count": key_count,
            "api_keys_count": key_count,
            "avg_latency_ms": round(float(trace_data.avg_latency or 0.0), 1),
            "sessions_count": sess_count,
            "created_at": u.created_at.isoformat(),
        })

    return results
