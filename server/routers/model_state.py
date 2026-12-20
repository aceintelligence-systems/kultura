"""
Kultura Model Lifecycle State, Loading Progress SSE, Health & Queue Router.

Exposes:
- GET  /api/models/state            — current formal lifecycle state of models
- GET  /api/models/state/stream     — SSE stream of live model state transitions
- GET  /api/models/health           — 5-point per-model health probe
- GET  /api/models/queue            — inference slot queue / backpressure status
- POST /api/models/queue/{id}/cancel — cancel a queued inference request
"""

from __future__ import annotations

import json
from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse

from models import UserModel
from services.auth import get_current_user
from services.model_health import probe_model_health
from services.model_state import model_state_tracker
from services.orchestrator import orchestrator
from services.providers import get_provider
from services.slot_manager import slot_manager

router = APIRouter(prefix="/api/models", tags=["model-state"])


@router.get("/state")
async def get_model_states(
    provider: Optional[str] = Query(default=None),
    model: Optional[str] = Query(default=None),
    include_absent: bool = Query(default=False),
    current_user: UserModel = Depends(get_current_user),
) -> Dict[str, Any]:
    """Return current tracked model lifecycle states (optionally filtered)."""
    records = model_state_tracker.list_records(provider, include_absent=include_absent)
    if model:
        records = [r for r in records if r.get("model") == model]
    counts: Dict[str, int] = {}
    for rec in records:
        counts[rec["state"]] = counts.get(rec["state"], 0) + 1
    return {
        "total": len(records),
        "counts": counts,
        "models": records,
    }


@router.get("/state/stream")
async def stream_model_states(
    provider: Optional[str] = Query(default=None),
    model: Optional[str] = Query(default=None),
    include_initial: bool = Query(default=True),
    current_user: UserModel = Depends(get_current_user),
):
    """Stream live per-model state transitions (LOADING progress, READY, EVICTED, ERROR) as SSE."""
    async def sse():
        async for evt in model_state_tracker.subscribe(
            provider=provider,
            model=model,
            include_initial=include_initial,
        ):
            event_name = evt.get("event", "model_state")
            yield f"event: {event_name}\ndata: {json.dumps(evt)}\n\n"

    return StreamingResponse(
        sse(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "Connection": "keep-alive", "X-Accel-Buffering": "no"},
    )


@router.get("/health")
async def model_health(
    provider: Optional[str] = Query(default=None),
    model: Optional[str] = Query(default=None),
    run_smoke: bool = Query(default=True),
    smoke_timeout_s: float = Query(default=8.0, ge=1.0, le=60.0),
    current_user: UserModel = Depends(get_current_user),
) -> Dict[str, Any]:
    """Run the 5-point model health probe (process, state, VRAM, template, smoke test)."""
    provider_name = provider or orchestrator.active_provider
    if not provider_name:
        raise HTTPException(status_code=400, detail="No provider specified and no active provider loaded")
    try:
        get_provider(provider_name)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    target_model = model or (
        orchestrator.active_model if orchestrator.active_provider == provider_name else None
    )
    return await probe_model_health(
        provider_name,
        target_model,
        run_smoke=run_smoke,
        smoke_timeout_s=smoke_timeout_s,
    )


@router.get("/queue")
async def inference_queue_status(
    provider: Optional[str] = Query(default=None),
    current_user: UserModel = Depends(get_current_user),
) -> Dict[str, Any]:
    """Return active inference slots and waiting FIFO queue with positions."""
    return slot_manager.get_status(provider)


@router.post("/queue/{waiter_id}/cancel")
async def cancel_queued_request(
    waiter_id: str,
    current_user: UserModel = Depends(get_current_user),
) -> Dict[str, Any]:
    """Cancel a queued (not yet active) inference request by waiter id."""
    from services.permissions import PERMISSION_MODELS_LOAD, has_permission

    if not has_permission(current_user, PERMISSION_MODELS_LOAD):
        raise HTTPException(
            status_code=403,
            detail=f"Forbidden: Missing permission '{PERMISSION_MODELS_LOAD}'.",
        )
    cancelled = await slot_manager.cancel_waiter(waiter_id)
    return {"cancelled": cancelled, "waiter_id": waiter_id}
