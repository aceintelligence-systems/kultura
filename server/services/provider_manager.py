"""
Kultura Provider Lifecycle Manager
Manages independent concurrent start/stop controls for Docker engines and external host bridges,
tracking per-provider uptime and real-time SSE liquid-fill progress streams without killing peers.
"""

import asyncio
import logging
from pathlib import Path
import time
from typing import Any, AsyncGenerator, Dict, List, Optional

from core.config import settings
from core.registry import PROVIDER_REGISTRY
from services.docker_manager import docker_manager
from services.providers import get_provider
from services.vram_manager import vram_manager

logger = logging.getLogger("kultura.provider_manager")

# Internal registry kind -> the provider_mode string the frontend has always expected.
_API_MODE = {"docker": "docker_managed", "external": "external_bridge"}


class ProviderLifecycleManager:
    def __init__(self) -> None:
        self._states: Dict[str, Dict[str, Any]] = {}
        self._locks: Dict[str, asyncio.Lock] = {}
        self._subscribers: Dict[str, List[asyncio.Queue]] = {}
        self._tasks: Dict[str, asyncio.Task] = {}
        self._started_at: Dict[str, float] = {}
        self._disconnected_bridges: set[str] = set()

    def _lock_for(self, pid: str) -> asyncio.Lock:
        if pid not in self._locks:
            self._locks[pid] = asyncio.Lock()
        return self._locks[pid]

    def is_bridge_disconnected(self, pid: str) -> bool:
        return pid in self._disconnected_bridges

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

    async def start_provider(self, pid: str) -> Dict[str, Any]:
        """Start only {pid} without terminating peer providers or evicting unrelated VRAM."""
        if pid not in PROVIDER_REGISTRY:
            raise ValueError(f"Unknown provider '{pid}'")
        self._disconnected_bridges.discard(pid)
        cur = self._states.get(pid, {})
        if cur.get("lifecycle_state") in ("starting", "stopping"):
            return cur
        self._set_state(pid, "starting_container", 20, "Initializing...", "starting")
        task = asyncio.create_task(self._boot_worker(pid))
        self._tasks[pid] = task
        await asyncio.sleep(0)
        return self._states[pid]

    async def _boot_worker(self, pid: str) -> None:
        async with self._lock_for(pid):
            spec = PROVIDER_REGISTRY[pid]
            provider = get_provider(pid)

            if spec.kind == "external":
                self._set_state(pid, "booting_runtime", 55, "Probing host bridge...", "starting")
                await asyncio.sleep(0.15)
                if await provider.check_health():
                    self._set_state(pid, "ready", 100, "Online", "online")
                else:
                    self._set_state(pid, "error", 0, "Unreachable", "error", error=spec.bridge_hint)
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

                orchestrator.touch()
                self._set_state(pid, "ready", 100, "Online", "online")
            except Exception as e:
                logger.warning(f"Provider boot error on {pid}: {e}")
                self._set_state(pid, "error", 0, "Error", "error", error=str(e))

    async def stop_provider(self, pid: str) -> Dict[str, Any]:
        """Stop only {pid} cleanly without disturbing other online providers."""
        if pid not in PROVIDER_REGISTRY:
            raise ValueError(f"Unknown provider '{pid}'")
        async with self._lock_for(pid):
            spec = PROVIDER_REGISTRY[pid]
            provider = get_provider(pid)
            self._set_state(pid, "stopping", 0, "Stopping...", "stopping")
            await provider.unload()
            if spec.kind == "docker":
                await docker_manager.stop_container(spec.container_name, timeout=10)
            else:
                self._disconnected_bridges.add(pid)

            vram_manager.mark_unloaded(pid)
            from services.orchestrator import orchestrator
            if orchestrator.active_provider == pid:
                orchestrator.active_provider = None
                orchestrator.active_model = None
            self._set_state(pid, "offline", 0, "Offline", "offline")
            return self._states[pid]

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
