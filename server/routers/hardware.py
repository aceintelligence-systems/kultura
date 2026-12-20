"""Hardware detection, model suggestion, and live resource WebSocket endpoints."""
from __future__ import annotations

import asyncio
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect
from pydantic import BaseModel

from services.hardware_detector import get_hardware_profile
from services.hub_semantic_search import hybrid_search_models
from services.model_registry import suggest_models

router = APIRouter(tags=["hardware"])


class SemanticSearchRequest(BaseModel):
    query: str
    models: List[Dict[str, Any]]


@router.post("/api/hub/semantic-search")
async def hub_semantic_search(req: SemanticSearchRequest):
    """Hybrid vector + BM25 search over Model Hub items."""
    return hybrid_search_models(req.query, req.models)


@router.get("/api/hardware")
async def read_hardware():
    """Return full hardware profile (GPU/VRAM, RAM, disk, CPU), cached ~2s."""
    return get_hardware_profile()


@router.get("/api/suggest")
async def read_suggestions(
    category: Optional[str] = Query(default=None, description="chat|code|vision|embedding"),
):
    """Return ranked list of registry models that fit detected hardware."""
    hw = get_hardware_profile()
    return suggest_models(hw, category=category)


@router.websocket("/ws/resources")
async def ws_resources(websocket: WebSocket):
    """Push live hardware profile every 2 seconds."""
    await websocket.accept()
    try:
        while True:
            await websocket.send_json(get_hardware_profile(force_refresh=True))
            await asyncio.sleep(2.0)
    except WebSocketDisconnect:
        return
    except Exception:
        return
