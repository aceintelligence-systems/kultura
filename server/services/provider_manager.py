"""
Kultura Provider Lifecycle Manager
Enforces mutually-exclusive lifecycle control for Docker engines and external host bridges:
exactly ONE provider may be online at a time. Starting a provider takes exclusive GPU control
by stopping/disconnecting every peer before booting the target, and startup/status reconciliation
cleans up any pre-existing concurrent state. Real-time SSE progress streams are preserved.
"""

import asyncio
import logging
from pathlib import Path
import time
from typing import Any, AsyncGenerator, Dict, List, Optional

from core.config import settings
from core.registry import PROVIDER_REGISTRY
from services.docker_manager import docker_manager
from services.model_state import model_state_tracker
from services.providers import get_provider
from services.vram_manager import vram_manager

logger = logging.getLogger("kultura.provider_manager")

# Internal registry kind -> the provider_mode string the frontend has always expected.
_API_MODE = {"docker": "docker_managed", "external": "external_bridge"}


class ProviderLifecycleManager:
    def __init__(self) -> None:
        self._states: Dict[str, Dict[str, Any]] = {}
        self._subscribers: Dict[str, List[asyncio.Queue]] = {}
        self._tasks: Dict[str, asyncio.Task] = {}
        self._started_at: Dict[str, float] = {}
        # Providers taken offline by mutual exclusion (Docker stop or external bridge disconnect).
        self._inactive_providers: set[str] = set()
        self._active_provider: Optional[str] = None
        # Serializes start/stop/reconcile transitions so only one lifecycle operation runs at once.
        self._transition_lock = asyncio.Lock()
        self._desired_start: Optional[str] = None
        self._bg_tasks: set[asyncio.Task] = set()

    def is_bridge_disconnected(self, pid: str) -> bool:
        """True when the gateway has deliberately taken this provider offline."""
        return pid in self._inactive_providers

    def begin_model_load(self, pid: str) -> None:
        """Transfer active ownership to `pid` before loading weights so mutual exclusion never suppresses it."""
        if pid not in PROVIDER_REGISTRY:
            return
        prev = self._active_provider
        self._inactive_providers.discard(pid)
        self._desired_start = pid
        self._active_provider = pid
        if prev and prev != pid:
            self.suppress_excess_provider(prev)

    def finish_model_load(self, pid: str) -> None:
        """Mark `pid` online once model weights are ready in VRAM."""
        if pid not in PROVIDER_REGISTRY:
            return
        self._inactive_providers.discard(pid)
        self._desired_start = pid
        self._active_provider = pid
        self._set_state(pid, "ready", 100, "Online", "online")

    def _set_state(
        self, pid: str, stage: str, progress: int, label: str, state_name: str, error: Optional[str] = None
    ) -> None:
        if state_name == "online" and pid not in self._started_at:
            self._started_at[pid] = time.time()
        elif state_name in ("offline", "error"):
            self._started_at.pop(pid, None)

        payload: Dict[str, Any] = {
            "provider": pid,
            "stage": stage,
            "progress": progress,
            "label": label,
            "lifecycle_state": state_name,
        }
        if pid in self._started_at:
            payload["uptime_seconds"] = max(0, int(time.time() - self._started_at[pid]))
        if error:
            payload["error"] = error
        self._states[pid] = payload
        for q in list(self._subscribers.get(pid, [])):
            try:
                q.put_nowait(payload)
            except Exception:
                pass

    def get_snapshot(self, pid: str, is_healthy: bool, container_running: bool) -> Dict[str, Any]:
        spec = PROVIDER_REGISTRY.get(pid)
        mode = _API_MODE.get(spec.kind, "external_bridge") if spec else "external_bridge"
        st = self._states.get(pid)
        if st and st.get("lifecycle_state") in ("starting", "stopping"):
            return {
                "provider_mode": mode,
                "lifecycle_state": st["lifecycle_state"],
                "boot_progress": st["progress"],
                "boot_label": st["label"],
                "last_error": st.get("error"),
                "uptime_seconds": None,
            }
        if self.is_bridge_disconnected(pid):
            return {
                "provider_mode": mode,
                "lifecycle_state": "offline",
                "boot_progress": 0,
                "boot_label": "Offline",
                "last_error": None,
                "uptime_seconds": None,
            }
        if is_healthy and not self.is_bridge_disconnected(pid):
            if pid not in self._started_at:
                self._started_at[pid] = time.time()
            uptime = max(0, int(time.time() - self._started_at[pid]))
            return {
                "provider_mode": mode,
                "lifecycle_state": "online",
                "boot_progress": 100,
                "boot_label": "Online",
                "last_error": None,
                "uptime_seconds": uptime,
            }
        self._started_at.pop(pid, None)
        if st and st.get("lifecycle_state") == "error" and not container_running:
            return {
                "provider_mode": mode,
                "lifecycle_state": "error",
                "boot_progress": 0,
                "boot_label": "Error",
                "last_error": st.get("error"),
                "uptime_seconds": None,
            }
        return {
            "provider_mode": mode,
            "lifecycle_state": "starting" if container_running else "offline",
            "boot_progress": 60 if container_running else 0,
            "boot_label": "Booting" if container_running else "Offline",
            "last_error": None,
            "uptime_seconds": None,
        }

    def resolve_online_provider(self, healthy: List[str]) -> Optional[str]:
        """Pick the single provider allowed to stay online from the currently healthy set."""
        healthy_set = set(healthy)
        ordered = [pid for pid in PROVIDER_REGISTRY if pid in healthy_set]
        keeper: Optional[str] = None
        if not ordered:
            keeper = None
        elif self._active_provider in healthy_set:
            keeper = self._active_provider
        else:
            try:
                from services.orchestrator import orchestrator
                if orchestrator.active_provider in healthy_set:
                    keeper = orchestrator.active_provider
            except Exception:
                pass
            if keeper is None:
                tracked = [pid for pid in ordered if pid in self._started_at]
                if tracked:
                    keeper = max(tracked, key=lambda pid: self._started_at[pid])
                else:
                    keeper = ordered[0]
        self._active_provider = keeper
        return keeper

    def suppress_excess_provider(self, pid: str) -> None:
        """Immediately mark a non-keeper offline and schedule real container/bridge shutdown."""
        if pid not in PROVIDER_REGISTRY or pid == self._active_provider:
            return
        self._inactive_providers.add(pid)
        self._started_at.pop(pid, None)
        if self._states.get(pid, {}).get("lifecycle_state") != "offline":
            self._set_state(pid, "offline", 0, "Offline", "offline")
        self._clear_orchestrator_pointer(pid)

        async def _cleanup() -> None:
            async with self._transition_lock:
                # Abort if the user explicitly restarted this provider before cleanup ran.
                if pid not in self._inactive_providers:
                    return
                await self._deactivate_provider(pid, silent=True)

        task = asyncio.create_task(_cleanup())
        self._bg_tasks.add(task)
        task.add_done_callback(self._bg_tasks.discard)

    def _clear_orchestrator_pointer(self, pid: str) -> None:
        try:
            from services.orchestrator import orchestrator
            if orchestrator.active_provider == pid:
                orchestrator.active_provider = None
                orchestrator.active_model = None
        except Exception:
            pass

    async def _deactivate_provider(self, pid: str, silent: bool = False) -> None:
        """Take one provider offline: stop its Docker container or disconnect an external bridge."""
        spec = PROVIDER_REGISTRY.get(pid)
        if not spec:
            return
        self._inactive_providers.add(pid)
        if not silent:
            self._set_state(pid, "stopping", 0, "Stopping...", "stopping")
        if spec.kind == "docker" and spec.container_name:
            try:
                await docker_manager.stop_container(spec.container_name, timeout=10)
            except asyncio.CancelledError:
                raise
            except Exception as e:
                logger.warning(f"Failed to stop peer container for {pid}: {e}")
        else:
            try:
                provider = get_provider(pid)
                await provider.stop_runtime()
            except asyncio.CancelledError:
                raise
            except Exception as e:
                logger.warning(f"Peer bridge stop notice ({pid}): {e}")
        vram_manager.mark_unloaded(pid)
        model_state_tracker.evict_provider(pid, f"Provider '{pid}' taken offline")
        self._started_at.pop(pid, None)
        if self._active_provider == pid:
            self._active_provider = None
        self._clear_orchestrator_pointer(pid)
        if not silent:
            self._set_state(pid, "offline", 0, "Offline", "offline")
        else:
            # Keep the payload's progress/label consistent while remaining silent to SSE consumers.
            self._states.setdefault(pid, {
                "provider": pid,
                "stage": "offline",
                "progress": 0,
                "label": "Offline",
                "lifecycle_state": "offline",
            })

    async def _take_exclusive_control(self, active_pid: str) -> None:
        """Stop/disconnect every provider except active_pid before booting it."""
        self._active_provider = None
        for peer in list(PROVIDER_REGISTRY):
            if peer == active_pid:
                continue
            peer_task = self._tasks.get(peer)
            if peer_task and not peer_task.done() and peer_task is not asyncio.current_task():
                peer_task.cancel()
            await self._deactivate_provider(peer)
        try:
            from services.orchestrator import orchestrator
            if orchestrator.active_provider and orchestrator.active_provider != active_pid:
                orchestrator.active_provider = None
                orchestrator.active_model = None
        except Exception:
            pass

    async def start_provider(self, pid: str) -> Dict[str, Any]:
        """Start {pid} with exclusive GPU control, stopping every peer provider first."""
        if pid not in PROVIDER_REGISTRY:
            raise ValueError(f"Unknown provider '{pid}'")
        self._inactive_providers.discard(pid)
        self._desired_start = pid
        cur = self._states.get(pid, {})
        if cur.get("lifecycle_state") in ("starting", "stopping"):
            return cur
        self._set_state(pid, "starting_container", 10, "Taking exclusive GPU control...", "starting")
        task = asyncio.create_task(self._boot_worker(pid))
        self._tasks[pid] = task
        await asyncio.sleep(0)
        return self._states[pid]

    async def _boot_worker(self, pid: str) -> None:
        try:
            async with self._transition_lock:
                if self._desired_start != pid:
                    if self._states.get(pid, {}).get("lifecycle_state") == "starting":
                        self._set_state(pid, "offline", 0, "Offline", "offline")
                    return

                spec = PROVIDER_REGISTRY[pid]
                provider = get_provider(pid)

                # Mutual exclusion: every peer goes offline BEFORE the target starts booting.
                self._set_state(pid, "stopping_peers", 15, "Stopping other engines...", "starting")
                await self._take_exclusive_control(pid)

                if spec.kind == "external":
                    self._set_state(pid, "booting_runtime", 55, "Starting host runtime...", "starting")
                    started, start_err = await provider.start_runtime()
                    if not started:
                        self._active_provider = None
                        self._set_state(
                            pid, "error", 0, "Error", "error",
                            error=start_err or spec.bridge_hint,
                        )
                        return
                    ready = False
                    for attempt in range(45):
                        if self._desired_start != pid:
                            await self._deactivate_provider(pid)
                            return
                        if await provider.check_health():
                            ready = True
                            break
                        progress = min(95, 60 + attempt * 2)
                        if attempt % 5 == 0:
                            self._set_state(
                                pid, "booting_runtime", progress,
                                "Waiting for model server...", "starting",
                            )
                        await asyncio.sleep(1.0)
                    if not ready:
                        self._active_provider = None
                        self._set_state(
                            pid, "error", 0, "Error", "error",
                            error=f"{spec.display_name} did not become ready within 45s. {spec.bridge_hint or ''}".strip(),
                        )
                        return
                    if self._desired_start != pid:
                        await self._deactivate_provider(pid)
                        return
                    self._active_provider = pid
                    self._set_state(pid, "ready", 100, "Online", "online")
                    return

                try:
                    from services.docker_engine_launcher import restart_koboldcpp_with_model, restart_llamacpp_with_model
                    from services.orchestrator import orchestrator

                    self._set_state(pid, "starting_container", 45, "Starting container...", "starting")
                    c_name = spec.container_name
                    c_status = docker_manager.get_container_status(c_name)
                    if pid in ("llamacpp", "koboldcpp") and not c_status.get("exists"):
                        models_dir = Path(settings.MODELS_DIR) if Path(settings.MODELS_DIR).exists() else Path("./models").resolve()
                        first_gguf = next((f.name for f in sorted(models_dir.glob("*.gguf")) if "mmproj" not in f.name.lower()), None)
                        if not first_gguf:
                            raise RuntimeError(f"No .gguf models found in ./models to boot {provider.display_name}.")
                        if pid == "llamacpp":
                            started, _ = await restart_llamacpp_with_model(first_gguf)
                        else:
                            started = await restart_koboldcpp_with_model(first_gguf)
                    else:
                        started = await docker_manager.start_container(c_name)

                    if not started:
                        raise RuntimeError(f"Failed to start container '{c_name}'. Ensure Docker socket proxy is connected.")

                    self._set_state(pid, "booting_runtime", 75, "Initializing inference server...", "starting")
                    ready = False
                    for _ in range(45):
                        if await provider.check_health():
                            ready = True
                            break
                        await asyncio.sleep(1.0)
                    if not ready:
                        raise TimeoutError(f"{provider.display_name} did not become ready within 45s.")

                    if self._desired_start != pid:
                        await self._deactivate_provider(pid)
                        return

                    self._active_provider = pid
                    orchestrator.touch()
                    self._set_state(pid, "ready", 100, "Online", "online")
                except asyncio.CancelledError:
                    self._set_state(pid, "offline", 0, "Offline", "offline")
                    raise
                except Exception as e:
                    logger.warning(f"Provider boot error on {pid}: {e}")
                    self._active_provider = None
                    self._set_state(pid, "error", 0, "Error", "error", error=str(e))
        except asyncio.CancelledError:
            if self._states.get(pid, {}).get("lifecycle_state") != "online":
                self._set_state(pid, "offline", 0, "Offline", "offline")
            raise

    async def stop_provider(self, pid: str) -> Dict[str, Any]:
        """Stop {pid} cleanly and leave all other providers untouched."""
        if pid not in PROVIDER_REGISTRY:
            raise ValueError(f"Unknown provider '{pid}'")
        if self._desired_start == pid:
            self._desired_start = None
        pending = self._tasks.pop(pid, None)
        if pending and not pending.done():
            pending.cancel()
        async with self._transition_lock:
            spec = PROVIDER_REGISTRY[pid]
            self._inactive_providers.add(pid)
            self._set_state(pid, "stopping", 0, "Stopping...", "stopping")
            try:
                provider = get_provider(pid)
                await provider.stop_runtime()
            except asyncio.CancelledError:
                raise
            except Exception as e:
                logger.warning(f"Provider stop error on {pid}: {e}")
            if spec.kind == "docker" and spec.container_name:
                try:
                    await docker_manager.stop_container(spec.container_name, timeout=10)
                except asyncio.CancelledError:
                    raise
                except Exception as e:
                    logger.warning(f"Container stop error on {pid}: {e}")

            vram_manager.mark_unloaded(pid)
            model_state_tracker.evict_provider(pid, f"Provider '{pid}' stopped")
            self._started_at.pop(pid, None)
            if self._active_provider == pid:
                self._active_provider = None
            self._clear_orchestrator_pointer(pid)
            self._set_state(pid, "offline", 0, "Offline", "offline")
            return self._states[pid]

    async def enforce_single_active(self) -> Optional[str]:
        """Reconcile any pre-existing multi-provider state down to exactly one online engine."""
        async with self._transition_lock:
            pids = [pid for pid in PROVIDER_REGISTRY if not self.is_bridge_disconnected(pid)]

            async def _healthy(pid: str) -> tuple[str, bool]:
                try:
                    provider = get_provider(pid)
                    return pid, bool(await provider.check_health())
                except Exception:
                    return pid, False

            results = await asyncio.gather(*[_healthy(pid) for pid in pids])
            healthy = [pid for pid, ok in results if ok]
            keeper = self.resolve_online_provider(healthy)
            for pid in healthy:
                if pid != keeper:
                    await self._deactivate_provider(pid)
            if keeper:
                self._active_provider = keeper
                logger.info(f"Single-active provider reconciliation kept '{keeper}' online.")
            return keeper

    def schedule_reconciliation(self) -> asyncio.Task:
        """Fire-and-forget startup reconciliation with a strong task reference."""
        task = asyncio.create_task(self.enforce_single_active())
        self._bg_tasks.add(task)
        task.add_done_callback(self._bg_tasks.discard)
        return task

    async def list_all_available_models(self) -> List[Dict[str, Any]]:
        """Collect all unique models registered across all providers for integrations."""
        from services.providers import get_all_providers
        seen: set[str] = set()
        results: List[Dict[str, Any]] = []
        for pid, prov in get_all_providers().items():
            try:
                for m in await prov.list_models():
                    key = m.name or m.id
                    if key and key not in seen:
                        seen.add(key)
                        results.append({"id": key, "provider": pid, "is_active": m.is_active})
            except Exception:
                continue
        return results

    async def stream_status(self, pid: str) -> AsyncGenerator[Dict[str, Any], None]:
        if pid not in PROVIDER_REGISTRY:
            raise ValueError(f"Unknown provider '{pid}'")
        q: asyncio.Queue = asyncio.Queue()
        self._subscribers.setdefault(pid, []).append(q)
        try:
            provider = get_provider(pid)
            healthy = (await provider.check_health()) and not self.is_bridge_disconnected(pid)
            c_run = docker_manager.get_container_status(PROVIDER_REGISTRY[pid].container_name or "").get("running", False)
            initial = self._states.get(pid) or {
                "provider": pid,
                "stage": "ready" if healthy else ("booting_runtime" if c_run else "offline"),
                "progress": 100 if healthy else (60 if c_run else 0),
                "label": "Online" if healthy else ("Booting" if c_run else "Offline"),
                "lifecycle_state": "online" if healthy else ("starting" if c_run else "offline"),
            }
            yield initial
            if initial.get("lifecycle_state") in ("online", "offline", "error") and self._states.get(pid, {}).get("lifecycle_state") != "starting":
                return
            while True:
                evt = await asyncio.wait_for(q.get(), timeout=55.0)
                yield evt
                if evt.get("lifecycle_state") in ("online", "offline", "error"):
                    break
        except asyncio.TimeoutError:
            pass
        finally:
            if pid in self._subscribers and q in self._subscribers[pid]:
                self._subscribers[pid].remove(q)


provider_manager = ProviderLifecycleManager()
