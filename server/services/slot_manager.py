"""
Kultura Inference Slot Manager — Queue, Backpressure & Cancellation.

Because a 4GB GPU cannot safely run concurrent model prefill/decode across
requests, inference requests acquire a per-provider slot before opening an
upstream stream. Waiting requests get a live queue position ("3rd in queue")
and are cancelled cleanly if the caller disconnects (the slot is always
returned and the next waiter is promoted).
"""

from __future__ import annotations

import asyncio
import logging
import time
import uuid
from contextlib import asynccontextmanager
from dataclasses import dataclass, field
from typing import Any, AsyncGenerator, Callable, Dict, List, Optional, Tuple

from core.config import settings

logger = logging.getLogger("kultura.slot_manager")


class QueueRequestCancelled(Exception):
    """Raised when a queued inference request is explicitly cancelled."""


def ordinal(n: int) -> str:
    """Return human ordinal: 1st, 2nd, 3rd, 4th, 11th, 21st..."""
    n = int(n)
    if 10 <= n % 100 <= 20:
        suffix = "th"
    else:
        suffix = {1: "st", 2: "nd", 3: "rd"}.get(n % 10, "th")
    return f"{n}{suffix}"


def queue_message(position: int, total: Optional[int] = None) -> str:
    if total is not None and total > 1:
        return f"{ordinal(position)} in queue ({total} waiting)"
    return f"{ordinal(position)} in queue"


@dataclass
class QueueLease:
    id: str
    provider: str
    model: str
    created_at: float = field(default_factory=time.time)
    acquired_at: Optional[float] = None
    released_at: Optional[float] = None
    state: str = "active"

    def to_dict(self) -> Dict[str, Any]:
        return {
            "id": self.id,
            "provider": self.provider,
            "model": self.model,
            "state": self.state,
            "created_at": self.created_at,
            "acquired_at": self.acquired_at,
            "released_at": self.released_at,
        }


@dataclass
class _Waiter:
    id: str
    provider: str
    model: str
    event: asyncio.Event = field(default_factory=asyncio.Event)
    lease: Optional[QueueLease] = None
    created_at: float = field(default_factory=time.time)
    position: int = 0
    on_queued: Optional[Callable[[int, int], None]] = None
    cancelled: bool = False


class SlotManager:
    """Per-provider concurrency slots with FIFO queue positions and cancellation."""

    def __init__(self, limit: Optional[int] = None) -> None:
        self._limit = limit
        self._active: Dict[str, Dict[str, QueueLease]] = {}
        self._waiters: List[_Waiter] = []
        self._lock = asyncio.Lock()

    @property
    def limit(self) -> int:
        if self._limit is not None:
            return max(1, int(self._limit))
        return max(1, int(getattr(settings, "MAX_CONCURRENT_INFERENCE", 1) or 1))

    def _notify_waiters_locked(self) -> None:
        per_provider_pos: Dict[str, int] = {}
        total = len(self._waiters)
        for waiter in self._waiters:
            per_provider_pos[waiter.provider] = per_provider_pos.get(waiter.provider, 0) + 1
            waiter.position = per_provider_pos[waiter.provider]
            if waiter.on_queued is not None:
                try:
                    waiter.on_queued(waiter.position, total)
                except Exception:
                    pass

    def _has_capacity_locked(self, provider: str) -> bool:
        return len(self._active.get(provider, {})) < self.limit

    def _grant_next_locked(self, provider: str) -> None:
        while self._has_capacity_locked(provider):
            candidate = next((w for w in self._waiters if w.provider == provider), None)
            if candidate is None:
                break
            self._waiters.remove(candidate)
            lease = QueueLease(
                id=candidate.id,
                provider=candidate.provider,
                model=candidate.model,
                created_at=candidate.created_at,
                acquired_at=time.time(),
                state="active",
            )
            self._active.setdefault(provider, {})[lease.id] = lease
            candidate.lease = lease
            candidate.event.set()
        self._notify_waiters_locked()

    async def acquire(
        self,
        provider: str,
        model: str,
        *,
        on_queued: Optional[Callable[[int, int], None]] = None,
    ) -> QueueLease:
        """Acquire a slot or wait in FIFO queue. Cancellation removes the waiter."""
        provider = str(provider)
        model = str(model)
        async with self._lock:
            if self._has_capacity_locked(provider):
                lease = QueueLease(
                    id=uuid.uuid4().hex,
                    provider=provider,
                    model=model,
                    acquired_at=time.time(),
                    state="active",
                )
                self._active.setdefault(provider, {})[lease.id] = lease
                return lease

            waiter = _Waiter(
                id=uuid.uuid4().hex,
                provider=provider,
                model=model,
                on_queued=on_queued,
            )
            self._waiters.append(waiter)
            # Notify everyone so positions stay accurate.
            self._notify_waiters_locked()
            position = sum(1 for w in self._waiters if w.provider == provider)
            logger.info(f"Inference request queued for {provider}/{model}: {queue_message(position)}")
            waiter.position = position

        try:
            await waiter.event.wait()
            if waiter.cancelled:
                raise QueueRequestCancelled(f"Queued request for {provider}/{model} was cancelled")
            assert waiter.lease is not None
            return waiter.lease
        except (asyncio.CancelledError, GeneratorExit):
            async with self._lock:
                released: Optional[QueueLease] = None
                if waiter.lease is None:
                    if waiter in self._waiters:
                        self._waiters.remove(waiter)
                else:
                    released = waiter.lease
                if released is not None:
                    self._active.get(released.provider, {}).pop(released.id, None)
                    released.state = "cancelled"
                    released.released_at = time.time()
                self._grant_next_locked(provider)
                self._notify_waiters_locked()
            raise

    async def release(self, lease: Optional[QueueLease]) -> None:
        if lease is None:
            return
        async with self._lock:
            if lease.state != "active":
                return
            lease.state = "released"
            lease.released_at = time.time()
            self._active.get(lease.provider, {}).pop(lease.id, None)
            self._grant_next_locked(lease.provider)
            if not self._active.get(lease.provider):
                self._active.pop(lease.provider, None)
            self._notify_waiters_locked()

    @asynccontextmanager
    async def slot(self, provider: str, model: str) -> AsyncGenerator[QueueLease, None]:
        lease = await self.acquire(provider, model)
        try:
            yield lease
        finally:
            await self.release(lease)

    async def cancel_waiter(self, waiter_id: str) -> bool:
        """Cancel a queued request by id (e.g. an explicit server-side abort)."""
        async with self._lock:
            waiter = next((w for w in self._waiters if w.id == waiter_id), None)
            if waiter is None:
                return False
            self._waiters.remove(waiter)
            waiter.cancelled = True
            waiter.event.set()
            self._grant_next_locked(waiter.provider)
            self._notify_waiters_locked()
            return True

    def get_status(self, provider: Optional[str] = None) -> Dict[str, Any]:
        active: List[Dict[str, Any]] = []
        for prov, leases in self._active.items():
            if provider and prov != provider:
                continue
            for lease in leases.values():
                active.append(lease.to_dict())

        waiting: List[Dict[str, Any]] = []
        counts: Dict[str, int] = {}
        totals: Dict[str, int] = {}
        for waiter in self._waiters:
            totals[waiter.provider] = totals.get(waiter.provider, 0) + 1
        for waiter in self._waiters:
            if provider and waiter.provider != provider:
                continue
            counts[waiter.provider] = counts.get(waiter.provider, 0) + 1
            pos = counts[waiter.provider]
            waiting.append({
                "id": waiter.id,
                "provider": waiter.provider,
                "model": waiter.model,
                "position": pos,
                "total": totals.get(waiter.provider, pos),
                "message": queue_message(pos, totals.get(waiter.provider)),
                "created_at": waiter.created_at,
            })
        return {
            "limit_per_provider": self.limit,
            "active_count": len(active),
            "waiting_count": len(waiting),
            "active": active,
            "waiting": waiting,
        }

    def position_of(self, waiter_id: str) -> Optional[int]:
        counts: Dict[str, int] = {}
        for waiter in self._waiters:
            counts[waiter.provider] = counts.get(waiter.provider, 0) + 1
            if waiter.id == waiter_id:
                return counts[waiter.provider]
        return None


slot_manager = SlotManager()


async def acquire_with_updates(
    manager: SlotManager,
    provider: str,
    model: str,
) -> AsyncGenerator[Tuple[str, Any], None]:
    """
    Async generator yielding:
      ("queued", {"queue_position": N, "queue_total": T, "message": "..."})
      ...
      ("acquired", QueueLease)

    Safe against consumer cancellation: the underlying acquire task is cancelled
    and any already-granted lease is released.
    """
    events: asyncio.Queue = asyncio.Queue()

    def _on_queued(pos: int, total: int) -> None:
        events.put_nowait({
            "queue_position": pos,
            "queue_total": total,
            "message": queue_message(pos, total),
        })

    task = asyncio.create_task(manager.acquire(provider, model, on_queued=_on_queued))
    lease: Optional[QueueLease] = None
    task_consumed = False

    async def _reclaim_task_lease() -> None:
        if not task.done():
            task.cancel()
        try:
            granted = await task
        except (asyncio.CancelledError, Exception):
            return
        if granted is not None:
            try:
                await manager.release(granted)
            except Exception:
                pass

    try:
        while True:
            if task.done():
                lease = task.result()
                task_consumed = True
                break
            get_task = asyncio.create_task(events.get())
            done: set[asyncio.Task] = set()
            try:
                done, _ = await asyncio.wait({task, get_task}, return_when=asyncio.FIRST_COMPLETED)
            finally:
                if not get_task.done():
                    get_task.cancel()
                try:
                    await get_task
                except (asyncio.CancelledError, Exception):
                    pass
            if get_task in done and not get_task.cancelled():
                try:
                    payload = get_task.result()
                except Exception:
                    payload = None
                if payload is not None:
                    yield ("queued", payload)
        # Ownership of the lease transfers to the consumer when ("acquired", lease)
        # is yielded; clear our local reference first so generator close after the
        # yield cannot release a lease the consumer now owns.
        acquired = lease
        lease = None
        yield ("acquired", acquired)
    except (asyncio.CancelledError, GeneratorExit):
        if not task_consumed:
            await _reclaim_task_lease()
        if lease is not None:
            await manager.release(lease)
            lease = None
        raise
    finally:
        if not task.done():
            await _reclaim_task_lease()
