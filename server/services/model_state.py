"""
Kultura Formal Per-Model Lifecycle State Machine.

Tracks every model through explicit, validated lifecycle states:

    ABSENT -> DOWNLOADING -> ON_DISK -> LOADING -> WARMING_UP -> READY
    READY <-> IDLE
    any active state -> EVICTED (-> ON_DISK / ABSENT)

Provides:
- Thread/task-safe in-memory state records keyed by (provider, model).
- Validated transitions (invalid transitions raise InvalidModelStateTransition).
- An async pub/sub event stream for SSE / WebSocket consumers so the UI can
  render live model load progress instead of an indeterminate spinner.
"""

from __future__ import annotations

import asyncio
import logging
import time
from dataclasses import dataclass, field
from enum import Enum
from typing import Any, AsyncGenerator, Dict, Iterable, List, Optional, Tuple

logger = logging.getLogger("kultura.model_state")


class InvalidModelStateTransition(ValueError):
    """Raised when a model lifecycle transition is not part of the state machine."""


class ModelState(str, Enum):
    ABSENT = "ABSENT"
    DOWNLOADING = "DOWNLOADING"
    ON_DISK = "ON_DISK"
    LOADING = "LOADING"
    WARMING_UP = "WARMING_UP"
    READY = "READY"
    IDLE = "IDLE"
    EVICTED = "EVICTED"
    ERROR = "ERROR"


ALLOWED_TRANSITIONS: Dict[ModelState, set[ModelState]] = {
    ModelState.ABSENT: {
        ModelState.DOWNLOADING,
        ModelState.ON_DISK,
        ModelState.EVICTED,
        ModelState.ERROR,
    },
    ModelState.DOWNLOADING: {
        ModelState.ON_DISK,
        ModelState.ABSENT,
        ModelState.EVICTED,
        ModelState.ERROR,
    },
    ModelState.ON_DISK: {
        ModelState.LOADING,
        ModelState.EVICTED,
        ModelState.ABSENT,
        ModelState.ERROR,
        ModelState.DOWNLOADING,
    },
    ModelState.LOADING: {
        ModelState.WARMING_UP,
        ModelState.READY,
        ModelState.ON_DISK,
        ModelState.EVICTED,
        ModelState.ERROR,
        ModelState.LOADING,
    },
    ModelState.WARMING_UP: {
        ModelState.READY,
        ModelState.ERROR,
        ModelState.EVICTED,
        ModelState.LOADING,
    },
    ModelState.READY: {
        ModelState.IDLE,
        ModelState.EVICTED,
        ModelState.LOADING,
        ModelState.ERROR,
    },
    ModelState.IDLE: {
        ModelState.READY,
        ModelState.EVICTED,
        ModelState.LOADING,
        ModelState.ERROR,
    },
    ModelState.EVICTED: {
        ModelState.ABSENT,
        ModelState.ON_DISK,
        ModelState.LOADING,
        ModelState.ERROR,
        ModelState.DOWNLOADING,
    },
    ModelState.ERROR: {
        ModelState.ABSENT,
        ModelState.ON_DISK,
        ModelState.LOADING,
        ModelState.EVICTED,
        ModelState.DOWNLOADING,
    },
}

_DEFAULT_PROGRESS: Dict[ModelState, int] = {
    ModelState.ABSENT: 0,
    ModelState.DOWNLOADING: 5,
    ModelState.ON_DISK: 0,
    ModelState.LOADING: 25,
    ModelState.WARMING_UP: 90,
    ModelState.READY: 100,
    ModelState.IDLE: 100,
    ModelState.EVICTED: 0,
    ModelState.ERROR: 0,
}

# States in which weights are considered resident in GPU VRAM.
RESIDENT_STATES = {ModelState.READY, ModelState.IDLE}


@dataclass
class ModelStateRecord:
    provider: str
    model: str
    state: ModelState = ModelState.ABSENT
    previous_state: Optional[ModelState] = None
    progress: int = 0
    message: str = ""
    error: Optional[str] = None
    updated_at: float = field(default_factory=time.time)
    load_started_at: Optional[float] = None
    loaded_at: Optional[float] = None
    load_time_ms: Optional[float] = None
    vram_bytes: Optional[int] = None
    warmup_tokens: Optional[int] = None

    def to_dict(self) -> Dict[str, Any]:
        return {
            "provider": self.provider,
            "model": self.model,
            "state": self.state.value,
            "previous_state": self.previous_state.value if self.previous_state else None,
            "progress": self.progress,
            "message": self.message,
            "error": self.error,
            "updated_at": self.updated_at,
            "load_started_at": self.load_started_at,
            "loaded_at": self.loaded_at,
            "load_time_ms": self.load_time_ms,
            "vram_bytes": self.vram_bytes,
            "warmup_tokens": self.warmup_tokens,
        }


class ModelStateTracker:
    """In-memory formal state machine + pub/sub event fan-out for every model."""

    def __init__(self) -> None:
        self._records: Dict[Tuple[str, str], ModelStateRecord] = {}
        self._subscribers: List[asyncio.Queue] = []
        self._persist_enabled: bool = False
        self._persist_tasks: set[asyncio.Task] = set()
        self._persist_lock: Optional[asyncio.Lock] = None

    def _get_persist_lock(self) -> asyncio.Lock:
        if self._persist_lock is None:
            self._persist_lock = asyncio.Lock()
        return self._persist_lock

    # --------------------------------------------------------------- persistence
    async def hydrate_from_db(self) -> int:
        """Restore persisted model lifecycle records (called during app startup)."""
        try:
            from sqlalchemy import select
            from database import async_session_factory
            from models import ModelStateModel
        except Exception:
            return 0
        restored = 0
        try:
            async with async_session_factory() as db:
                res = await db.execute(select(ModelStateModel))
                rows = res.scalars().all()
            transient = {
                ModelState.LOADING,
                ModelState.WARMING_UP,
                ModelState.DOWNLOADING,
            }
            for row in rows:
                try:
                    state = ModelState(row.state)
                except ValueError:
                    state = ModelState.ERROR
                if state in transient:
                    state = ModelState.ON_DISK
                rec = ModelStateRecord(
                    provider=row.provider,
                    model=row.model,
                    state=state,
                    previous_state=None,
                    progress=100 if state in RESIDENT_STATES else 0,
                    message=row.message or state.value,
                    error=row.error,
                    updated_at=float(row.updated_at.timestamp()) if row.updated_at else time.time(),
                    loaded_at=float(row.loaded_at.timestamp()) if row.loaded_at else None,
                    load_time_ms=row.load_time_ms,
                    vram_bytes=row.vram_bytes,
                    warmup_tokens=row.warmup_tokens,
                )
                self._records[self._key(rec.provider, rec.model)] = rec
                restored += 1
        except Exception as exc:
            logger.debug(f"Model state hydration skipped: {exc}")
            return 0
        self._persist_enabled = True
        if restored:
            logger.info(f"Restored {restored} persisted model lifecycle state record(s).")
        return restored

    def _schedule_persist(self, record: ModelStateRecord) -> None:
        if not self._persist_enabled:
            return
        try:
            loop = asyncio.get_running_loop()
        except RuntimeError:
            return
        task = loop.create_task(self._persist_record(record, record.to_dict()))
        self._persist_tasks.add(task)
        task.add_done_callback(self._persist_tasks.discard)

    async def _persist_record(self, record: ModelStateRecord, snapshot: Dict[str, Any]) -> None:
        try:
            from datetime import datetime
            from sqlalchemy import select
            from database import async_session_factory
            from models import ModelStateModel

            async with self._get_persist_lock():
                async with async_session_factory() as db:
                    res = await db.execute(
                        select(ModelStateModel).where(
                            ModelStateModel.provider == record.provider,
                            ModelStateModel.model == record.model,
                        )
                    )
                    row = res.scalar_one_or_none()
                    if row is None:
                        row = ModelStateModel(provider=record.provider, model=record.model)
                        db.add(row)
                    row.state = snapshot["state"]
                    row.progress = int(snapshot.get("progress") or 0)
                    row.message = snapshot.get("message") or ""
                    row.error = snapshot.get("error")
                    row.load_time_ms = snapshot.get("load_time_ms")
                    row.vram_bytes = snapshot.get("vram_bytes")
                    row.warmup_tokens = snapshot.get("warmup_tokens")
                    if snapshot.get("loaded_at"):
                        row.loaded_at = datetime.utcfromtimestamp(float(snapshot["loaded_at"]))
                    else:
                        row.loaded_at = None
                    await db.commit()
        except Exception as exc:
            logger.debug(f"Model state persist skipped ({record.provider}/{record.model}): {exc}")

    # ------------------------------------------------------------------ internal
    @staticmethod
    def _key(provider: str, model: str) -> Tuple[str, str]:
        return (str(provider), str(model))

    def _notify(self, record: ModelStateRecord) -> None:
        payload = {"event": "model_state", **record.to_dict()}
        for queue in list(self._subscribers):
            try:
                queue.put_nowait(payload)
            except Exception:
                pass

    # ------------------------------------------------------------------ queries
    @staticmethod
    def can_transition(current: ModelState, target: ModelState) -> bool:
        return target == current or target in ALLOWED_TRANSITIONS.get(current, set())

    def get_state(self, provider: str, model: str) -> ModelState:
        rec = self._records.get(self._key(provider, model))
        return rec.state if rec else ModelState.ABSENT

    def get_record(self, provider: str, model: str) -> Optional[Dict[str, Any]]:
        rec = self._records.get(self._key(provider, model))
        return rec.to_dict() if rec else None

    def is_ready(self, provider: str, model: str) -> bool:
        return self.get_state(provider, model) in RESIDENT_STATES

    def list_records(
        self,
        provider: Optional[str] = None,
        *,
        include_absent: bool = False,
    ) -> List[Dict[str, Any]]:
        out: List[Dict[str, Any]] = []
        for rec in self._records.values():
            if provider is not None and rec.provider != provider:
                continue
            if not include_absent and rec.state == ModelState.ABSENT:
                continue
            out.append(rec.to_dict())
        return sorted(out, key=lambda r: (r["provider"], r["model"]))

    def summary(self) -> Dict[str, Any]:
        counts: Dict[str, int] = {}
        for rec in self._records.values():
            counts[rec.state.value] = counts.get(rec.state.value, 0) + 1
        return {
            "total": len(self._records),
            "counts": counts,
            "models": [
                rec.to_dict()
                for rec in sorted(
                    self._records.values(),
                    key=lambda r: (r.provider, r.model),
                )
            ],
        }

    # --------------------------------------------------------------- transitions
    def transition(
        self,
        provider: str,
        model: str,
        target: ModelState | str,
        *,
        progress: Optional[int] = None,
        message: Optional[str] = None,
        error: Optional[str] = None,
        load_time_ms: Optional[float] = None,
        vram_bytes: Optional[int] = None,
        warmup_tokens: Optional[int] = None,
        force: bool = False,
    ) -> Dict[str, Any]:
        target_state = target if isinstance(target, ModelState) else ModelState(str(target).upper())
        key = self._key(provider, model)
        rec = self._records.get(key)
        if rec is None:
            rec = ModelStateRecord(provider=str(provider), model=str(model))
            self._records[key] = rec

        previous = rec.state
        if not force and not self.can_transition(previous, target_state):
            raise InvalidModelStateTransition(
                f"Invalid model state transition for {provider}/{model}: "
                f"{previous.value} -> {target_state.value}"
            )

        now = time.time()
        rec.previous_state = previous
        rec.state = target_state
        rec.updated_at = now
        rec.progress = (
            int(progress)
            if progress is not None
            else _DEFAULT_PROGRESS.get(target_state, rec.progress)
        )
        if message is not None:
            rec.message = message
        elif target_state == previous and not rec.message:
            rec.message = target_state.value

        if error is not None:
            rec.error = error
        elif target_state in (ModelState.READY, ModelState.IDLE, ModelState.LOADING, ModelState.ON_DISK):
            rec.error = None

        if target_state == ModelState.LOADING and previous != ModelState.LOADING:
            rec.load_started_at = now
            rec.loaded_at = None
        if target_state in RESIDENT_STATES and previous not in RESIDENT_STATES:
            rec.loaded_at = now
            if load_time_ms is None and rec.load_started_at is not None:
                load_time_ms = round((now - rec.load_started_at) * 1000.0, 1)
        if load_time_ms is not None:
            rec.load_time_ms = round(float(load_time_ms), 1)
        if vram_bytes is not None:
            rec.vram_bytes = int(vram_bytes)
        if warmup_tokens is not None:
            rec.warmup_tokens = int(warmup_tokens)
        if target_state == ModelState.EVICTED:
            rec.loaded_at = None
            rec.progress = 0
        if target_state == ModelState.ERROR and error:
            rec.error = error

        payload = rec.to_dict()
        self._notify(rec)
        self._schedule_persist(rec)
        return payload

    # Convenience wrappers used by orchestrator / providers
    def mark_downloading(self, provider: str, model: str, message: str = "Downloading weights...") -> Dict[str, Any]:
        return self.transition(provider, model, ModelState.DOWNLOADING, progress=5, message=message, force=True)

    def mark_on_disk(self, provider: str, model: str, message: str = "Weights found on disk") -> Dict[str, Any]:
        state = self.get_state(provider, model)
        if state in (ModelState.ON_DISK, ModelState.READY, ModelState.IDLE, ModelState.LOADING, ModelState.WARMING_UP):
            rec = self._records.get(self._key(provider, model))
            return rec.to_dict() if rec else {}
        return self.transition(provider, model, ModelState.ON_DISK, message=message)

    def mark_loading(self, provider: str, model: str, message: str = "Loading weights into VRAM...", progress: int = 25) -> Dict[str, Any]:
        return self.transition(provider, model, ModelState.LOADING, progress=progress, message=message, force=True)

    def mark_warming_up(self, provider: str, model: str, message: str = "Running warm-up pass...", progress: int = 90) -> Dict[str, Any]:
        return self.transition(provider, model, ModelState.WARMING_UP, progress=progress, message=message)

    def mark_ready(
        self,
        provider: str,
        model: str,
        *,
        message: str = "Ready in VRAM",
        load_time_ms: Optional[float] = None,
        vram_bytes: Optional[int] = None,
        warmup_tokens: Optional[int] = None,
    ) -> Dict[str, Any]:
        return self.transition(
            provider,
            model,
            ModelState.READY,
            progress=100,
            message=message,
            load_time_ms=load_time_ms,
            vram_bytes=vram_bytes,
            warmup_tokens=warmup_tokens,
            force=True,
        )

    def mark_idle(self, provider: str, model: str, message: str = "Idle in VRAM") -> Dict[str, Any]:
        if self.get_state(provider, model) != ModelState.READY:
            return self.get_record(provider, model) or {}
        return self.transition(provider, model, ModelState.IDLE, progress=100, message=message)

    def mark_evicted(self, provider: str, model: str, message: str = "Evicted from VRAM") -> Dict[str, Any]:
        return self.transition(provider, model, ModelState.EVICTED, progress=0, message=message, force=True)

    def mark_error(self, provider: str, model: str, error: str) -> Dict[str, Any]:
        return self.transition(provider, model, ModelState.ERROR, progress=0, message="Error", error=error, force=True)

    def mark_absent(self, provider: str, model: str) -> Dict[str, Any]:
        return self.transition(provider, model, ModelState.ABSENT, progress=0, message="Not installed", force=True)

    # ------------------------------------------------------------------ bulk ops
    def sync_on_disk(self, provider: str, model_names: Iterable[str]) -> None:
        """Register models discovered on disk as ON_DISK when not already tracked."""
        for model_name in model_names:
            if not model_name:
                continue
            state = self.get_state(provider, model_name)
            if state in (ModelState.ABSENT, ModelState.EVICTED, ModelState.ERROR):
                try:
                    self.transition(
                        provider,
                        model_name,
                        ModelState.ON_DISK,
                        progress=0,
                        message="Weights found on disk",
                        force=True,
                    )
                except Exception:
                    pass

    def evict_provider(self, provider: str, message: str = "Provider offline — model evicted") -> None:
        """Transition every resident/loading model for `provider` to EVICTED."""
        for (prov, model), rec in list(self._records.items()):
            if prov != provider:
                continue
            if rec.state not in (ModelState.ABSENT, ModelState.EVICTED):
                try:
                    self.transition(
                        prov,
                        model,
                        ModelState.EVICTED,
                        progress=0,
                        message=message,
                        force=True,
                    )
                except Exception:
                    pass

    def evict_all(self, message: str = "VRAM globally ejected — model evicted") -> None:
        """Transition every tracked non-absent model to EVICTED."""
        for (prov, model), rec in list(self._records.items()):
            if rec.state in (ModelState.ABSENT, ModelState.EVICTED):
                continue
            try:
                self.transition(
                    prov,
                    model,
                    ModelState.EVICTED,
                    progress=0,
                    message=message,
                    force=True,
                )
            except Exception:
                pass

    # ---------------------------------------------------------------- streaming
    async def subscribe(
        self,
        provider: Optional[str] = None,
        model: Optional[str] = None,
        *,
        include_initial: bool = True,
        heartbeat_s: float = 30.0,
    ) -> AsyncGenerator[Dict[str, Any], None]:
        """Yield snapshot records then live transition events, filtered by provider/model."""
        queue: asyncio.Queue = asyncio.Queue()
        self._subscribers.append(queue)

        def _matches(evt: Dict[str, Any]) -> bool:
            if provider and evt.get("provider") != provider:
                return False
            if model and evt.get("model") != model:
                return False
            return True

        try:
            if include_initial:
                for rec in self.list_records(provider, include_absent=True):
                    if model and rec.get("model") != model:
                        continue
                    yield {"event": "model_state", **rec}
            while True:
                try:
                    evt = await asyncio.wait_for(queue.get(), timeout=heartbeat_s)
                except asyncio.TimeoutError:
                    yield {"event": "heartbeat", "ts": time.time()}
                    continue
                if _matches(evt):
                    yield evt
        finally:
            if queue in self._subscribers:
                self._subscribers.remove(queue)


model_state_tracker = ModelStateTracker()
