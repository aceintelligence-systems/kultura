"""Hardware detection service for GPU, VRAM, RAM, disk, and CPU."""
from __future__ import annotations

import logging
import os
import platform
import shutil
import subprocess
import time
from typing import Any, Dict, List

try:
    import psutil  # type: ignore
except ImportError:  # pragma: no cover
    psutil = None

logger = logging.getLogger("kultura.services.hardware_detector")

_CACHE_TTL_SEC = 2.0
_cached_profile: Dict[str, Any] | None = None
_cached_at: float = 0.0


def _detect_gpus() -> tuple[List[Dict[str, Any]], str]:
    """Query GPUs via nvidia-smi -> pynvml -> ollama /api/ps -> torch.cuda -> cpu."""
    # 1. nvidia-smi
    if shutil.which("nvidia-smi"):
        try:
            out = subprocess.check_output(
                [
                    "nvidia-smi",
                    "--query-gpu=name,memory.total,memory.free",
                    "--format=csv,noheader,nounits",
                ],
                stderr=subprocess.DEVNULL,
                text=True,
                timeout=3,
            )
            gpus: List[Dict[str, Any]] = []
            for idx, line in enumerate(out.strip().splitlines()):
                parts = [p.strip() for p in line.split(",")]
                if len(parts) < 3:
                    continue
                total_mb = float(parts[1])
                free_mb = float(parts[2])
                used_mb = max(0.0, total_mb - free_mb)
                gpus.append(
                    {
                        "index": idx,
                        "name": parts[0],
                        "total_mb": round(total_mb, 1),
                        "used_mb": round(used_mb, 1),
                        "free_mb": round(free_mb, 1),
                        "total_gb": round(total_mb / 1024.0, 2),
                        "used_gb": round(used_mb / 1024.0, 2),
                        "free_gb": round(free_mb / 1024.0, 2),
                    }
                )
            if gpus:
                logger.info("HardwareDetector GPU source=nvidia-smi count=%d", len(gpus))
                return gpus, "nvidia-smi"
        except Exception as exc:
            logger.debug("nvidia-smi query failed: %s", exc)

    # 2. pynvml (nvidia_ml_py)
    try:
        try:
            import nvidia_ml_py as pynvml  # type: ignore
        except ImportError:
            import warnings
            with warnings.catch_warnings():
                warnings.simplefilter("ignore", category=FutureWarning)
                import pynvml  # type: ignore
        pynvml.nvmlInit()
        count = pynvml.nvmlDeviceGetCount()
        gpus = []
        for idx in range(count):
            handle = pynvml.nvmlDeviceGetHandleByIndex(idx)
            info = pynvml.nvmlDeviceGetMemoryInfo(handle)
            raw_name = pynvml.nvmlDeviceGetName(handle)
            name = raw_name.decode("utf-8", errors="ignore") if isinstance(raw_name, bytes) else str(raw_name)
            total_mb = round(info.total / (1024 * 1024), 1)
            used_mb = round(info.used / (1024 * 1024), 1)
            free_mb = round(info.free / (1024 * 1024), 1)
            gpus.append(
                {
                    "index": idx,
                    "name": name,
                    "total_mb": total_mb,
                    "used_mb": used_mb,
                    "free_mb": free_mb,
                    "total_gb": round(total_mb / 1024.0, 2),
                    "used_gb": round(used_mb / 1024.0, 2),
                    "free_gb": round(free_mb / 1024.0, 2),
                }
            )
        if gpus:
            logger.info("HardwareDetector GPU source=pynvml count=%d", len(gpus))
            return gpus, "pynvml"
    except Exception as exc:
        logger.debug("pynvml query failed: %s", exc)

    # 3. Ollama /api/ps fallback
    try:
        import urllib.request, json
        ollama_base = os.getenv("OLLAMA_HOST", "http://ollama:11434").rstrip("/")
        with urllib.request.urlopen(f"{ollama_base}/api/ps", timeout=1.5) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            models = data.get("models") or []
            vram_bytes = sum(int(m.get("size_vram") or 0) for m in models)
            if vram_bytes > 0:
                used_mb = round(vram_bytes / (1024 * 1024), 1)
                total_mb = max(4096.0, used_mb)
                free_mb = max(0.0, total_mb - used_mb)
                logger.info("HardwareDetector GPU source=ollama_ps used_mb=%.1f", used_mb)
                return [
                    {
                        "index": 0,
                        "name": "Ollama GPU",
                        "total_mb": total_mb,
                        "used_mb": used_mb,
                        "free_mb": free_mb,
                        "total_gb": round(total_mb / 1024.0, 2),
                        "used_gb": round(used_mb / 1024.0, 2),
                        "free_gb": round(free_mb / 1024.0, 2),
                    }
                ], "ollama_ps"
    except Exception as exc:
        logger.debug("ollama /api/ps fallback failed: %s", exc)

    # 4. torch.cuda fallback
    try:
        import torch  # type: ignore
        if torch.cuda.is_available():
            gpus = []
            for idx in range(torch.cuda.device_count()):
                free_b, total_b = torch.cuda.mem_get_info(idx)
                total_mb = round(total_b / (1024 * 1024), 1)
                free_mb = round(free_b / (1024 * 1024), 1)
                used_mb = max(0.0, total_mb - free_mb)
                gpus.append(
                    {
                        "index": idx,
                        "name": torch.cuda.get_device_name(idx),
                        "total_mb": total_mb,
                        "used_mb": used_mb,
                        "free_mb": free_mb,
                        "total_gb": round(total_mb / 1024.0, 2),
                        "used_gb": round(used_mb / 1024.0, 2),
                        "free_gb": round(free_mb / 1024.0, 2),
                    }
                )
            if gpus:
                logger.info("HardwareDetector GPU source=torch.cuda count=%d", len(gpus))
                return gpus, "torch.cuda"
    except Exception as exc:
        logger.debug("torch.cuda fallback failed: %s", exc)

    logger.info("HardwareDetector GPU source=cpu (no GPU detected)")
    return [], "cpu"


def _detect_ram() -> Dict[str, float]:
    if psutil is None:
        return {"total_gb": 0.0, "used_gb": 0.0, "free_gb": 0.0, "percent": 0.0}
    vm = psutil.virtual_memory()
    gb = 1024.0**3
    return {
        "total_gb": round(vm.total / gb, 2),
        "used_gb": round(vm.used / gb, 2),
        "free_gb": round(vm.available / gb, 2),
        "percent": round(vm.percent, 1),
    }


def _detect_disk() -> Dict[str, float]:
    path = "/data" if os.path.exists("/data") else "/"
    if psutil is None:
        return {"total_gb": 0.0, "used_gb": 0.0, "free_gb": 0.0, "percent": 0.0}
    du = psutil.disk_usage(path)
    gb = 1024.0**3
    return {
        "total_gb": round(du.total / gb, 2),
        "used_gb": round(du.used / gb, 2),
        "free_gb": round(du.free / gb, 2),
        "percent": round(du.percent, 1),
    }


def _detect_cpu() -> Dict[str, Any]:
    cores = os.cpu_count() or 1
    percent = 0.0
    if psutil is not None:
        cores = psutil.cpu_count(logical=True) or cores
        percent = round(psutil.cpu_percent(interval=None), 1)
    return {
        "cores": cores,
        "model": platform.processor() or platform.machine() or "CPU",
        "percent": percent,
    }


def get_hardware_profile(force_refresh: bool = False) -> Dict[str, Any]:
    """Return full hardware profile, cached for ~2 seconds."""
    global _cached_profile, _cached_at
    now = time.monotonic()
    if not force_refresh and _cached_profile is not None and (now - _cached_at) < _CACHE_TTL_SEC:
        return _cached_profile

    gpus, gpu_source = _detect_gpus()
    total_vram_gb = round(sum(g["total_gb"] for g in gpus), 2)
    free_vram_gb = round(sum(g["free_gb"] for g in gpus), 2)
    used_vram_gb = round(sum(g["used_gb"] for g in gpus), 2)

    profile: Dict[str, Any] = {
        "gpus": gpus,
        "has_gpu": len(gpus) > 0,
        "source": gpu_source,
        "total_vram_gb": total_vram_gb,
        "used_vram_gb": used_vram_gb,
        "free_vram_gb": free_vram_gb,
        "ram": _detect_ram(),
        "disk": _detect_disk(),
        "cpu": _detect_cpu(),
        "timestamp": time.time(),
    }
    _cached_profile = profile
    _cached_at = now
    return profile
