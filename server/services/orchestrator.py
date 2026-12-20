import asyncio
import logging
import time
from typing import Optional, Dict, Any, List, AsyncGenerator
import httpx
from core.config import settings
from core.model_capabilities import enrich_model_info, resolve_model_capabilities
from core.registry import list_docker_providers
from schemas.provider_schemas import ModelCapabilitiesSchema, ProviderStatus, VramStatus
from services.docker_manager import docker_manager
from services.providers import get_provider, get_all_providers
from services.model_state import ModelState, RESIDENT_STATES, model_state_tracker
from services.oom_fallback import format_oom_message, is_oom_error, plan_oom_fallbacks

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

        raw_entries: List[Dict[str, Any]] = []
        recent_activity = (time.time() - self.last_activity) < 30.0
        for name, p in providers.items():
            container_status = docker_manager.get_container_status(p.container_name) if p.container_name else {}
            is_healthy = (await p.check_health()) and not provider_manager.is_bridge_disconnected(name)
            # During heavy prefill/generation on single-slot engines, /health can momentarily lag.
            # Keep the active streaming provider marked healthy while its container is still running.
            if (
                not is_healthy
                and recent_activity
                and self.active_provider == name
                and p.is_container
                and container_status.get("running", False)
                and not provider_manager.is_bridge_disconnected(name)
            ):
                is_healthy = True
            raw_entries.append({
                "name": name,
                "provider": p,
                "is_healthy": is_healthy,
                "container_running": container_status.get("running", False),
                "container_exists": container_status.get("exists", False),
            })

        # Mutual exclusion: never report (or leave) more than one provider online.
        healthy_names = [e["name"] for e in raw_entries if e["is_healthy"]]
        keeper = provider_manager.resolve_online_provider(healthy_names)
        suppressed = {name for name in healthy_names if name != keeper}
        for name in suppressed:
            provider_manager.suppress_excess_provider(name)

        for entry in raw_entries:
            name = entry["name"]
            p = entry["provider"]
            is_healthy = entry["is_healthy"] and name not in suppressed
            container_running = entry["container_running"]
            container_exists = entry["container_exists"]

            if is_healthy:
                status = "running"
            elif p.is_container and (container_exists or docker_manager.is_available()) and name not in suppressed:
                status = "standby"
            else:
                status = "offline"

            try:
                models = await p.list_models() if not provider_manager.is_bridge_disconnected(name) else []
                models_count = len(models)
            except Exception:
                models = []
                models_count = 0

            model_names = [m.name or m.id for m in models if (m.name or m.id)]
            if model_names:
                model_state_tracker.sync_on_disk(name, model_names)

            active_model = self.active_model if (self.active_provider == name and is_healthy) else None
            if is_healthy and not active_model and models:
                active_entry = next((m for m in models if getattr(m, "is_active", False)), None)
                if active_entry is not None:
                    active_model = active_entry.name or active_entry.id
                    self.active_provider = name
                    self.active_model = active_model

            if is_healthy and active_model:
                state = model_state_tracker.get_state(name, active_model)
                if state in (ModelState.ABSENT, ModelState.ON_DISK, ModelState.EVICTED, ModelState.ERROR):
                    model_state_tracker.mark_ready(name, active_model, message="Active in engine")

            active_caps = None
            if active_model:
                matched = next((m for m in models if m.name == active_model or m.id == active_model), None)
                if matched is not None:
                    enrich_model_info(matched)
                    active_caps = matched.capabilities
                else:
                    active_caps = ModelCapabilitiesSchema(**resolve_model_capabilities(active_model, name).to_dict())

            lc = provider_manager.get_snapshot(name, is_healthy, container_running)
            results.append(
                ProviderStatus(
                    name=name,
                    display_name=p.display_name,
                    status=status,
                    is_container=p.is_container,
                    container_running=container_running,
                    active_model=active_model,
                    active_capabilities=active_caps,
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
        from services.vram_manager import (
            get_gpu_memory_for_process_patterns,
            get_gpu_processes,
            get_live_vram_metrics,
            vram_manager,
        )

        from services.host_bridge_client import bridge_gpu_processes

        vram = get_live_vram_metrics()
        total_mb = float(vram.get("total_mb", 0.0) or 0.0)
        raw_used_mb = float(vram.get("used_mb", 0.0) or 0.0)
        gpu_name = vram.get("gpu_name")
        # Prefer host-side process names (gateway PID namespace cannot resolve host processes).
        gpu_processes = await bridge_gpu_processes()
        if not gpu_processes or all(
            str(p.get("process_name") or "").startswith("[") for p in gpu_processes
        ):
            gpu_processes = get_gpu_processes()

        providers = get_all_providers()
        observed: List[Dict[str, Any]] = []
        from services.provider_manager import provider_manager

        ollama_p = providers.get("ollama")
        if ollama_p and not provider_manager.is_bridge_disconnected("ollama"):
            try:
                base_url = await ollama_p._resolve_url()
                async with httpx.AsyncClient(timeout=1.5) as client:
                    resp = await client.get(f"{base_url}/api/ps")
                    if resp.status_code == 200:
                        for pm in resp.json().get("models", []):
                            m_name = pm.get("name")
                            if not m_name:
                                continue
                            vbytes = pm.get("size_vram") or 0
                            m_mb = round(vbytes / (1024 * 1024), 1)
                            observed.append({"provider": "ollama", "model": m_name, "vram_mb": m_mb})
            except Exception as e:
                logger.debug(f"Error querying Ollama VRAM: {e}")

        process_patterns = {
            "llamacpp": ("llama-server",),
            "koboldcpp": ("kobold",),
            "lmstudio": ("lm-studio", "lmstudio"),
            "jan": ("jan-llama-worker",),
        }

        for spec in list_docker_providers():
            eng_name = spec.id
            if eng_name == "ollama" or not spec.container_name:
                continue
            if provider_manager.is_bridge_disconnected(eng_name):
                continue
            if docker_manager.get_container_status(spec.container_name).get("running", False):
                eng_model = None
                try:
                    eng_models = await providers[eng_name].list_models()
                    active_entry = next((m for m in eng_models if getattr(m, "is_active", False)), None)
                    if active_entry is not None:
                        eng_model = active_entry.name or active_entry.id
                except Exception as e:
                    logger.debug(f"Error listing active models for {eng_name}: {e}")
                if not eng_model and self.active_provider == eng_name and self.active_model:
                    eng_model = self.active_model
                if eng_model:
                    proc_mb = get_gpu_memory_for_process_patterns(
                        gpu_processes, process_patterns.get(eng_name, ())
                    )
                    observed.append({
                        "provider": eng_name,
                        "model": eng_model,
                        "vram_mb": proc_mb,
                    })

        for ext_name in ("lmstudio", "jan"):
            ext_p = providers.get(ext_name)
            if not ext_p or provider_manager.is_bridge_disconnected(ext_name):
                continue
            try:
                ext_models = await ext_p.list_models()
                active_models = [m for m in ext_models if getattr(m, "is_active", False)]
                if not active_models:
                    continue
                proc_mb = get_gpu_memory_for_process_patterns(
                    gpu_processes, process_patterns.get(ext_name, ())
                )
                share_mb = round(proc_mb / len(active_models), 1) if active_models else 0.0
                for m in active_models:
                    observed.append({
                        "provider": ext_name,
                        "model": m.name or m.id,
                        "vram_mb": share_mb,
                    })
            except Exception as e:
                logger.debug(f"Error listing external provider models for {ext_name}: {e}")

        synced = vram_manager.sync_observed(observed)
        for entry in synced:
            entry_provider = entry["provider"]
            entry_model = entry["model"]
            state = model_state_tracker.get_state(entry_provider, entry_model)
            if state not in (ModelState.LOADING, ModelState.WARMING_UP):
                model_state_tracker.sync_on_disk(entry_provider, [entry_model])
                if state not in RESIDENT_STATES:
                    model_state_tracker.mark_ready(
                        entry_provider,
                        entry_model,
                        message="Observed resident in VRAM",
                        vram_bytes=int(float(entry.get("vram_mb") or 0.0) * 1024 * 1024),
                    )
        if synced:
            newest = max(synced, key=lambda x: x["loaded_at"])
            self.active_provider = self.active_provider or newest["provider"]
            if self.active_provider == newest["provider"]:
                self.active_model = newest["model"]
            else:
                self.active_provider = newest["provider"]
                self.active_model = newest["model"]
        else:
            self.active_provider = None
            self.active_model = None

        # Always report the actual GPU memory reading from hardware telemetry.
        used_mb = round(raw_used_mb, 1)
        free_mb = max(0.0, round(total_mb - used_mb, 1))
        pct = round((used_mb / total_mb) * 100, 1) if total_mb > 0 else 0.0

        return VramStatus(
            gpu_name=gpu_name,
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
        model_state_tracker.evict_all("VRAM globally ejected")
        self.active_provider = None
        self.active_model = None
        logger.info("VRAM eviction complete. GPU memory freed.")
        return True

    async def _list_model_names(self, provider_name: str, provider: Any) -> List[str]:
        try:
            models = await provider.list_models()
            return [m.name or m.id for m in models if (m.name or m.id)]
        except Exception:
            return []

    def _state_progress_payload(
        self,
        provider_name: str,
        model_name: str,
        payload: Dict[str, Any],
    ) -> Dict[str, Any]:
        record = model_state_tracker.get_record(provider_name, model_name) or {}
        enriched = dict(payload)
        enriched.setdefault("provider", provider_name)
        enriched.setdefault("model", model_name)
        enriched["state"] = record.get("state")
        if record.get("progress") is not None:
            enriched["progress"] = record.get("progress")
        if record.get("load_time_ms") is not None:
            enriched.setdefault("load_time_ms", record.get("load_time_ms"))
        if record.get("error"):
            enriched.setdefault("error", record.get("error"))
        return enriched

    async def load_model(
        self, provider_name: str, model_name: str, mmproj: Optional[str] = None
    ) -> AsyncGenerator[Dict[str, Any], None]:
        """
        Smart Co-Residency Loader:
        1. Reuses resident weights without reload if (provider, model) is already loaded.
        2. Queries live free VRAM; co-resides when free_vram >= estimated_vram + 300MB.
        3. Only evicts oldest loaded model (LRU) when free_vram is insufficient.

        Every stage updates the formal ModelStateTracker (ON_DISK -> LOADING ->
        WARMING_UP -> READY/ERROR) and SSE payloads carry `state` + `progress`.
        OOM failures include an ordered quant/CPU-offload fallback ladder.
        """
        from services.vram_manager import vram_manager
        from services.provider_manager import provider_manager

        completed = False
        started_load = False

        async def _error_event(msg: str) -> Dict[str, Any]:
            names = await self._list_model_names(provider_name, target)
            oom = is_oom_error(msg)
            if oom:
                msg = format_oom_message(target.display_name, model_name, names)
            model_state_tracker.mark_error(provider_name, model_name, msg)
            payload: Dict[str, Any] = {
                "step": "error",
                "message": msg,
                "provider": provider_name,
                "model": model_name,
            }
            if oom:
                payload["error_type"] = "gpu_oom"
                payload["fallback_ladder"] = plan_oom_fallbacks(model_name, names)
            return self._state_progress_payload(provider_name, model_name, payload)

        try:
            async with self._lock:
                provider_manager.begin_model_load(provider_name)
                target = get_provider(provider_name)
                cur_vram = await self.get_vram_status()
                already_resident = any(
                    m.provider == provider_name and m.model == model_name for m in cur_vram.loaded_models
                )
                if already_resident and await target.check_health():
                    provider_manager.finish_model_load(provider_name)
                    model_state_tracker.sync_on_disk(provider_name, [model_name])
                    if not model_state_tracker.is_ready(provider_name, model_name):
                        model_state_tracker.mark_ready(
                            provider_name,
                            model_name,
                            message=f"{model_name} already resident in VRAM",
                        )
                    self.active_provider = provider_name
                    self.active_model = model_name
                    self.touch()
                    completed = True
                    yield self._state_progress_payload(
                        provider_name,
                        model_name,
                        {
                            "step": "ready",
                            "message": f"{model_name} is already active in VRAM",
                            "provider": provider_name,
                            "model": model_name,
                        },
                    )
                    return

                model_state_tracker.sync_on_disk(provider_name, [model_name])
                started_load = True
                model_state_tracker.mark_loading(
                    provider_name,
                    model_name,
                    message=f"Preparing {model_name} for GPU VRAM...",
                    progress=15,
                )

                est_mb = await vram_manager.estimate_model_vram_mb(target, model_name)
                evictions = vram_manager.plan_evictions(provider_name, model_name, est_mb, cur_vram.free_mb)

                if evictions:
                    evicted_labels = [f"{e['model']} ({e['provider']})" for e in evictions]
                    yield self._state_progress_payload(
                        provider_name,
                        model_name,
                        {
                            "step": "warning",
                            "message": (
                                f"Insufficient free VRAM ({cur_vram.free_mb:.0f} MB free, ~{est_mb + 300:.0f} MB needed). "
                                f"LRU evicting: {', '.join(evicted_labels)}"
                            ),
                            "evicted": [e["model"] for e in evictions],
                        },
                    )
                    for ev in evictions:
                        model_state_tracker.mark_evicted(
                            ev["provider"],
                            ev["model"],
                            message=f"LRU evicted to make room for {model_name}",
                        )
                        try:
                            await get_provider(ev["provider"]).unload(ev["model"])
                        except Exception as e:
                            logger.debug(f"LRU unload notice ({ev['provider']}:{ev['model']}): {e}")
                        vram_manager.mark_unloaded(ev["provider"], ev["model"])
                    await asyncio.sleep(0.4)
                elif cur_vram.loaded_models:
                    yield self._state_progress_payload(
                        provider_name,
                        model_name,
                        {
                            "step": "loading_weights_to_vram",
                            "message": f"VRAM headroom OK ({cur_vram.free_mb:.0f} MB free) — co-residing {model_name}...",
                        },
                    )

                has_error = False
                try:
                    async for progress in target.load(model_name, mmproj):
                        step = progress.get("step")
                        message = progress.get("message", "")
                        if step == "error":
                            has_error = True
                            completed = True
                            yield await _error_event(message)
                            return
                        if step == "starting_container":
                            model_state_tracker.mark_loading(
                                provider_name, model_name, message=message or "Starting engine...", progress=35
                            )
                        elif step == "loading_weights_to_vram":
                            model_state_tracker.mark_loading(
                                provider_name, model_name, message=message or "Loading weights into VRAM...", progress=60
                            )
                        elif step == "ready":
                            model_state_tracker.mark_warming_up(
                                provider_name, model_name, message="Verifying engine health...", progress=90
                            )
                        else:
                            progress_val = int(progress.get("progress") or 70)
                            model_state_tracker.mark_loading(
                                provider_name, model_name, message=message or "Loading weights...", progress=progress_val
                            )
                        yield self._state_progress_payload(provider_name, model_name, progress)
                except (asyncio.CancelledError, GeneratorExit):
                    raise
                except Exception as exc:
                    has_error = True
                    completed = True
                    yield await _error_event(str(exc))
                    return

                if has_error:
                    completed = True
                    return

                model_state_tracker.mark_warming_up(
                    provider_name, model_name, message="Checking engine readiness...", progress=90
                )
                ready = await target.check_health()
                engine_verification: Optional[Dict[str, Any]] = None
                if ready and callable(getattr(target, "inspect_model", None)):
                    try:
                        for attempt in range(5):
                            engine_verification = await target.inspect_model(model_name)
                            if (
                                engine_verification.get("available")
                                and engine_verification.get("exists")
                                and engine_verification.get("resident")
                            ):
                                break
                            if attempt < 4:
                                await asyncio.sleep(0.3)
                        ready = bool(
                            engine_verification.get("available")
                            and engine_verification.get("exists")
                            and engine_verification.get("resident")
                        )
                    except Exception as exc:
                        engine_verification = {"detail": f"Engine verification failed: {str(exc)[:140]}"}
                        ready = False
                if ready:
                    provider_manager.finish_model_load(provider_name)
                    vram_manager.mark_loaded(provider_name, model_name, est_mb)
                    model_state_tracker.mark_ready(
                        provider_name,
                        model_name,
                        message=f"{model_name} active in GPU VRAM on {target.display_name}",
                        vram_bytes=int(est_mb * 1024 * 1024),
                    )
                    self.active_provider = provider_name
                    self.active_model = model_name
                    self.touch()
                    completed = True
                    yield self._state_progress_payload(
                        provider_name,
                        model_name,
                        {
                            "step": "ready",
                            "message": f"{model_name} active in GPU VRAM on {target.display_name}",
                            "provider": provider_name,
                            "model": model_name,
                        },
                    )
                else:
                    completed = True
                    verify_detail = (
                        str(engine_verification.get("detail") or "").strip()
                        if isinstance(engine_verification, dict)
                        else ""
                    )
                    if verify_detail:
                        yield await _error_event(
                            f"Model {model_name} did not verify ready on {target.display_name}: {verify_detail}"
                        )
                    else:
                        yield await _error_event(
                            f"Provider {target.display_name} is unreachable. Start it in the Provider menu first."
                        )
        finally:
            if not completed and started_load:
                try:
                    current = model_state_tracker.get_state(provider_name, model_name)
                    if current in (ModelState.LOADING, ModelState.WARMING_UP):
                        model_state_tracker.mark_error(
                            provider_name, model_name, "Model load stream cancelled before completion"
                        )
                except Exception:
                    pass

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
