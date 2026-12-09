"""
Kultura Smart Co-Residency VRAM Manager
Uses pynvml (with nvidia-smi fallback) to compute free VRAM, supports concurrent multi-model
co-residency when free_vram >= estimated_model_vram + 300MB, and performs targeted LRU eviction
only when memory headroom is exhausted.
"""

import logging
import time
from typing import Any, Dict, List, Optional
from services.docker_manager import docker_manager

logger = logging.getLogger("kultura.vram_manager")

VRAM_BUFFER_MB = 300.0
SINGLE_MODEL_ENGINES = {"llamacpp", "koboldcpp"}


def get_live_vram_metrics() -> Dict[str, float]:
    """Query live GPU memory via NVML (pynvml/nvidia_ml_py) first, falling back to nvidia-smi."""
    try:
        try:
            import nvidia_ml_py as pynvml
        except ImportError:
            import warnings
            with warnings.catch_warnings():
                warnings.simplefilter("ignore", category=FutureWarning)
                import pynvml

        pynvml.nvmlInit()
        handle = pynvml.nvmlDeviceGetHandleByIndex(0)
        info = pynvml.nvmlDeviceGetMemoryInfo(handle)
        total_mb = round(info.total / (1024 * 1024), 1)
        used_mb = round(info.used / (1024 * 1024), 1)
        free_mb = round(info.free / (1024 * 1024), 1)
        pct = round((used_mb / total_mb) * 100, 1) if total_mb > 0 else 0.0
        return {"total_mb": total_mb, "used_mb": used_mb, "free_mb": free_mb, "utilization_pct": pct}
    except Exception:
        return docker_manager.get_vram_usage()


class VramManager:
    def __init__(self) -> None:
        self._resident: Dict[tuple[str, str], Dict[str, Any]] = {}

    def mark_loaded(self, provider: str, model: str, vram_mb: float = 1200.0) -> None:
        key = (provider, model)
        now = time.time()
        existing = self._resident.get(key)
        self._resident[key] = {
            "provider": provider,
            "model": model,
            "vram_mb": round(float(vram_mb), 1),
            "loaded_at": existing["loaded_at"] if existing else now,
        }

    def mark_unloaded(self, provider: Optional[str] = None, model: Optional[str] = None) -> None:
        if provider is None and model is None:
            self._resident.clear()
            return
        for key in list(self._resident.keys()):
            if (provider is None or key[0] == provider) and (model is None or key[1] == model):
                del self._resident[key]

    def sync_observed(self, observed: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        """Reconcile in-memory LRU timestamps with live runtime telemetry."""
        seen_keys = set()
        now = time.time()
        for idx, item in enumerate(observed):
            key = (item["provider"], item["model"])
            seen_keys.add(key)
            prev = self._resident.get(key)
            self._resident[key] = {
                "provider": item["provider"],
                "model": item["model"],
                "vram_mb": round(float(item.get("vram_mb") or (prev or {}).get("vram_mb") or 0.0), 1),
                "loaded_at": prev["loaded_at"] if prev else now + (idx * 0.001),
            }
        for key in list(self._resident.keys()):
            if key not in seen_keys:
                del self._resident[key]
        return sorted(self._resident.values(), key=lambda x: x["loaded_at"])

    async def estimate_model_vram_mb(self, provider_obj: Any, model_name: str) -> float:
        try:
            models = await provider_obj.list_models()
            for m in models:
                if (m.name == model_name or m.id == model_name) and m.size_bytes:
                    return round((m.size_bytes / (1024 * 1024)) * 1.15, 1)
        except Exception:
            pass
        return 1200.0

    def plan_evictions(
        self,
        target_provider: str,
        target_model: str,
        estimated_mb: float,
        free_mb: float,
    ) -> List[Dict[str, Any]]:
        """
        Return ordered list of resident models to evict before loading target.
        Co-resides seamlessly whenever free_mb >= estimated_mb + 300MB.
        """
        evictions: List[Dict[str, Any]] = []
        reclaimed_mb = 0.0

        # Single-model container engines can only run one model at a time on their own container
        if target_provider in SINGLE_MODEL_ENGINES:
            for key, entry in list(self._resident.items()):
                if key[0] == target_provider and key[1] != target_model:
                    evictions.append(entry)
                    reclaimed_mb += max(float(entry.get("vram_mb") or 0.0), 800.0)

        needed_free = estimated_mb + VRAM_BUFFER_MB
        if free_mb + reclaimed_mb >= needed_free:
            return evictions

        evict_keys = {(e["provider"], e["model"]) for e in evictions}
        oldest_first = sorted(self._resident.values(), key=lambda x: x["loaded_at"])
        for entry in oldest_first:
            key = (entry["provider"], entry["model"])
            if key == (target_provider, target_model) or key in evict_keys:
                continue
            evictions.append(entry)
            evict_keys.add(key)
            reclaimed_mb += max(float(entry.get("vram_mb") or 0.0), 800.0)
            if free_mb + reclaimed_mb >= needed_free:
                break

        return evictions


vram_manager = VramManager()
