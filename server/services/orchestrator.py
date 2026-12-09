import asyncio
import logging
import time
from typing import Optional, Dict, Any, List, AsyncGenerator
import httpx
from core.config import settings
from core.registry import list_docker_providers
from schemas.provider_schemas import ProviderStatus, VramStatus
from services.docker_manager import docker_manager
from services.providers import get_provider, get_all_providers

logger = logging.getLogger("kultura.orchestrator")


class VramOrchestrator:
    """
    Zero-Waste VRAM Manager & Mutual-Exclusion Lifecycle Orchestrator.
    Ensures only ONE inference engine and ONE model occupies the 4GB GPU VRAM at any time.
    """

    def __init__(self):
        self.active_provider: Optional[str] = None
        self.active_model: Optional[str] = None
        self.last_activity: float = time.time()
        self._lock = asyncio.Lock()
        self._bg_task: Optional[asyncio.Task] = None

    def start_idle_checker(self):
        """Starts background idle timeout task."""
        if not self._bg_task:
            self._bg_task = asyncio.create_task(self._idle_worker())
            logger.info(f"Started Idle Auto-Unload TTL checker (timeout: {settings.AUTO_UNLOAD_MINUTES} mins).")

    def stop_idle_checker(self):
        if self._bg_task:
            self._bg_task.cancel()
            self._bg_task = None

    def touch(self):
        """Record activity to reset idle timer."""
        self.last_activity = time.time()

    async def get_providers_status(self) -> List[ProviderStatus]:
        providers = get_all_providers()
        results: List[ProviderStatus] = []

        from services.provider_manager import provider_manager

        for name, p in providers.items():
            is_healthy = (await p.check_health()) and not provider_manager.is_bridge_disconnected(name)
            container_status = docker_manager.get_container_status(p.container_name) if p.container_name else {}
            container_running = container_status.get("running", False)

            if is_healthy:
                status = "running"
            elif p.is_container and (container_status.get("exists") or docker_manager.is_available()):
                status = "standby"
            else:
                status = "offline"

            try:
                models = await p.list_models() if not provider_manager.is_bridge_disconnected(name) else []
                models_count = len(models)
            except Exception:
                models_count = 0

            active_model = self.active_model if self.active_provider == name else None
            if not active_model and name == "ollama" and models:
                for m in models:
                    if getattr(m, "is_active", False):
                        active_model = m.name
                        self.active_provider = "ollama"
                        self.active_model = m.name
                        break

            lc = provider_manager.get_snapshot(name, is_healthy, container_running)
            results.append(
                ProviderStatus(
                    name=name,
                    display_name=p.display_name,
                    status=status,
                    is_container=p.is_container,
                    container_running=container_running,
                    active_model=active_model,
                    base_url=p.get_base_url(),
                    models_count=models_count,
                    provider_mode=lc["provider_mode"],
                    lifecycle_state=lc["lifecycle_state"],
                    boot_progress=lc["boot_progress"],
                    boot_label=lc["boot_label"],
                    last_error=lc["last_error"],
                    uptime_seconds=lc.get("uptime_seconds"),
                )
            )
        return results

    async def get_vram_status(self) -> VramStatus:
        from schemas.provider_schemas import LoadedModelEntry
        from services.vram_manager import get_live_vram_metrics, vram_manager

        vram = get_live_vram_metrics()
        total_mb = vram.get("total_mb", 4096.0)
        raw_used_mb = vram.get("used_mb", 0.0)

        providers = get_all_providers()
        observed: List[Dict[str, Any]] = []
        ollama_vram_mb = 0.0

        ollama_p = providers.get("ollama")
        if ollama_p:
            try:
                base_url = await ollama_p._resolve_url()
                async with httpx.AsyncClient(timeout=1.5) as client:
                    resp = await client.get(f"{base_url}/api/ps")
                    if resp.status_code == 200:
                        for pm in resp.json().get("models", []):
                            m_name = pm.get("name")
                            if not m_name:
                                continue
                            vbytes = pm.get("size_vram") or pm.get("size") or 0
                            m_mb = round(vbytes / (1024 * 1024), 1)
                            ollama_vram_mb += round((pm.get("size_vram") or 0) / (1024 * 1024), 1)
                            observed.append({"provider": "ollama", "model": m_name, "vram_mb": m_mb})
            except Exception as e:
                logger.debug(f"Error querying Ollama VRAM: {e}")

        for spec in list_docker_providers():
            eng_name = spec.id
            if eng_name == "ollama" or not spec.container_name:
                continue
            if docker_manager.get_container_status(spec.container_name).get("running", False):
                eng_model = None
                try:
                    eng_models = await providers[eng_name].list_models()
                    eng_model = next((m.name for m in eng_models if m.is_active), None)
                except Exception:
                    pass
                observed.append({
                    "provider": eng_name,
                    "model": eng_model or (self.active_model if self.active_provider == eng_name else f"{eng_name}-model"),
                    "vram_mb": 2500.0,
                })

        for ext_name in ("lmstudio", "jan"):
            ext_p = providers.get(ext_name)
            if ext_p:
                try:
                    for m in await ext_p.list_models():
                        if m.is_active:
                            observed.append({"provider": ext_name, "model": m.name, "vram_mb": 1500.0})
                            break
                except Exception:
                    pass

        synced = vram_manager.sync_observed(observed)
        if not synced:
            self.active_provider = None
            self.active_model = None
            used_mb = 0.0
        else:
            newest = max(synced, key=lambda x: x["loaded_at"])
            self.active_provider = self.active_provider or newest["provider"]
            self.active_model = self.active_model or newest["model"]
            if raw_used_mb > 60:
                used_mb = round(raw_used_mb - 25.0, 1)
            elif ollama_vram_mb > 0:
                used_mb = round(ollama_vram_mb, 1)
            else:
                used_mb = round(sum(float(x.get("vram_mb") or 0.0) for x in synced), 1)

        free_mb = max(0.0, total_mb - used_mb)
        pct = round((used_mb / total_mb) * 100, 1) if total_mb > 0 else 0.0

        return VramStatus(
            total_mb=total_mb,
            used_mb=used_mb,
            free_mb=free_mb,
            utilization_pct=pct,
            active_provider=self.active_provider,
            active_model=self.active_model,
            loaded_models=[LoadedModelEntry(**entry) for entry in synced],
        )

    async def unload_all(self) -> bool:
        """Explicit VRAM Eject: evicts active models across engines and frees GPU memory."""
        from services.vram_manager import vram_manager

        logger.info("Executing explicit global VRAM eviction...")
        for p in get_all_providers().values():
            try:
                await p.unload()
            except Exception as e:
                logger.debug(f"Unload error on {p.name}: {e}")

        for spec in list_docker_providers():
            if spec.id != "ollama" and spec.container_name:
                await docker_manager.stop_container(spec.container_name, timeout=5)

        vram_manager.mark_unloaded()
        self.active_provider = None
        self.active_model = None
        logger.info("VRAM eviction complete. GPU memory freed.")
        return True

    async def load_model(
        self, provider_name: str, model_name: str, mmproj: Optional[str] = None
    ) -> AsyncGenerator[Dict[str, Any], None]:
        """
        Smart Co-Residency Loader:
        1. Reuses resident weights without reload if (provider, model) is already loaded.
        2. Queries live free VRAM; co-resides when free_vram >= estimated_vram + 300MB.
        3. Only evicts oldest loaded model (LRU) when free_vram is insufficient.
        """
        from services.vram_manager import vram_manager

        async with self._lock:
            target = get_provider(provider_name)
            cur_vram = await self.get_vram_status()
            already_resident = any(
                m.provider == provider_name and m.model == model_name for m in cur_vram.loaded_models
            )
            if already_resident and await target.check_health():
                self.active_provider = provider_name
                self.active_model = model_name
                self.touch()
                yield {
                    "step": "ready",
                    "message": f"{model_name} is already active in VRAM",
                    "provider": provider_name,
                    "model": model_name,
                }
                return

            est_mb = await vram_manager.estimate_model_vram_mb(target, model_name)
            evictions = vram_manager.plan_evictions(provider_name, model_name, est_mb, cur_vram.free_mb)

            if evictions:
                evicted_labels = [f"{e['model']} ({e['provider']})" for e in evictions]
                yield {
                    "step": "warning",
                    "message": (
                        f"Insufficient free VRAM ({cur_vram.free_mb:.0f} MB free, ~{est_mb + 300:.0f} MB needed). "
                        f"LRU evicting: {', '.join(evicted_labels)}"
                    ),
                    "evicted": [e["model"] for e in evictions],
                }
                for ev in evictions:
                    try:
                        await get_provider(ev["provider"]).unload(ev["model"])
                    except Exception as e:
                        logger.debug(f"LRU unload notice ({ev['provider']}:{ev['model']}): {e}")
                    vram_manager.mark_unloaded(ev["provider"], ev["model"])
                await asyncio.sleep(0.4)
            elif cur_vram.loaded_models:
                yield {
                    "step": "loading_weights_to_vram",
                    "message": f"VRAM headroom OK ({cur_vram.free_mb:.0f} MB free) — co-residing {model_name}...",
                }

            has_error = False
            async for progress in target.load(model_name, mmproj):
                yield progress
                if progress.get("step") == "error":
                    has_error = True
                    break

            if has_error:
                return

            ready = await target.check_health()
            if ready:
                vram_manager.mark_loaded(provider_name, model_name, est_mb)
                self.active_provider = provider_name
                self.active_model = model_name
                self.touch()
                yield {
                    "step": "ready",
                    "message": f"{model_name} active in GPU VRAM on {target.display_name}",
                    "provider": provider_name,
                    "model": model_name,
                }
            else:
                yield {
                    "step": "error",
                    "message": f"Provider {target.display_name} is unreachable. Start it in the Provider menu first.",
                    "provider": provider_name,
                    "model": model_name,
                }

    async def _idle_worker(self):
        """Periodic loop monitoring inactivity and auto-unloading VRAM."""
        while True:
            try:
                await asyncio.sleep(30)
                if self.active_provider and self.active_model:
                    idle_sec = time.time() - self.last_activity
                    limit_sec = settings.AUTO_UNLOAD_MINUTES * 60
                    if idle_sec > limit_sec:
                        logger.info(
                            f"Inactivity TTL reached ({idle_sec / 60:.1f} mins > {settings.AUTO_UNLOAD_MINUTES} mins). "
                            f"Auto-unloading VRAM."
                        )
                        async with self._lock:
                            await self.unload_all()
            except asyncio.CancelledError:
                break
            except Exception as e:
                logger.error(f"Error in idle worker: {e}")


orchestrator = VramOrchestrator()
