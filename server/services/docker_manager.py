"""
Kultura Docker Lifecycle Manager
Resolves inference-engine containers by docker-compose labels (com.docker.compose.
project / com.docker.compose.service) instead of hardcoded container names, so
lookups keep working even if Compose assigns a project-prefixed name (e.g.
"kultura-llamacpp-1"). Falls back to a direct name lookup when no compose
project can be detected (e.g. plain `docker run`, restricted socket proxy).
"""

import asyncio
import logging
import os
import shutil
import subprocess
import time
from typing import Optional, Dict, Any

from core.config import settings
from core.registry import list_docker_providers

try:
    import docker
    DOCKER_AVAILABLE = True
except ImportError:
    DOCKER_AVAILABLE = False

logger = logging.getLogger("kultura.docker")

_SELF_CONTAINER_CANDIDATES = ("kultura-gateway", "kultura", os.getenv("HOSTNAME", ""))
# container_name -> compose_service, derived from the registry (never hardcoded here).
_CONTAINER_TO_SERVICE: Dict[str, str] = {
    spec.container_name: spec.compose_service
    for spec in list_docker_providers()
    if spec.container_name and spec.compose_service
}


class DockerManager:
    """Manages Docker containers for inference engines and tracks GPU VRAM usage."""

    def __init__(self):
        self.client = None
        self._compose_project: Optional[str] = None
        self._discovery_cache: Dict[str, Dict[str, Any]] = {}
        self._discovery_cached_at: float = 0.0
        self._init_client()

    def _init_client(self):
        if not DOCKER_AVAILABLE:
            return
        last_err = None
        for factory in (
            lambda: docker.from_env(),
            lambda: docker.DockerClient(base_url="tcp://docker-socket-proxy:2375"),
        ):
            try:
                cli = factory()
                cli.ping()
                self.client = cli
                self._compose_project = self._detect_compose_project()
                logger.info(f"Connected to Docker daemon successfully (compose project: {self._compose_project}).")
                return
            except Exception as e:
                last_err = e
        logger.warning(f"Could not connect to Docker daemon: {last_err}. Container auto-management disabled.")
        self.client = None

    def is_available(self) -> bool:
        return self.client is not None

    def has_image(self, image_name: str) -> bool:
        if not self.client:
            return False
        try:
            self.client.images.get(image_name)
            return True
        except Exception:
            return False

    def _detect_compose_project(self) -> Optional[str]:
        if settings.COMPOSE_PROJECT_NAME:
            return settings.COMPOSE_PROJECT_NAME
        for cid in _SELF_CONTAINER_CANDIDATES:
            if not cid:
                continue
            try:
                c = self.client.containers.get(cid)
                proj = c.labels.get("com.docker.compose.project")
                if proj:
                    return proj
            except Exception:
                pass
        return None

    def _discover_services(self) -> Dict[str, Dict[str, Any]]:
        """Return {compose_service_or_custom_label: container_attrs} for the live project, cached briefly."""
        now = time.time()
        if now - self._discovery_cached_at < settings.DOCKER_LABEL_CACHE_TTL_S:
            return self._discovery_cache
        discovered: Dict[str, Dict[str, Any]] = {}
        if self.client and self._compose_project:
            try:
                filters = {"label": [f"com.docker.compose.project={self._compose_project}"]}
                for c in self.client.containers.list(all=True, filters=filters):
                    service = c.labels.get("com.docker.compose.service") or c.labels.get("kultura.provider.id")
                    if service:
                        discovered[service] = c.attrs
            except Exception as e:
                logger.debug(f"Compose label discovery failed: {e}")
        self._discovery_cache = discovered
        self._discovery_cached_at = now
        return discovered

    def invalidate_discovery(self) -> None:
        """Force the next lookup to re-query live container state (call after start/stop/recreate)."""
        self._discovery_cached_at = 0.0

    def _resolve_live_name(self, container_ref: str) -> str:
        service = _CONTAINER_TO_SERVICE.get(container_ref)
        if service:
            attrs = self._discover_services().get(service)
            if attrs:
                return attrs.get("Name", "").lstrip("/") or container_ref
        return container_ref

    def get_container_status(self, container_ref: str) -> Dict[str, Any]:
        """Check if a provider's container exists and is running, resolved dynamically."""
        if not self.client:
            return {"exists": False, "running": False, "status": "unknown"}
        try:
            container = self.client.containers.get(self._resolve_live_name(container_ref))
            return {
                "exists": True,
                "running": container.status == "running",
                "status": container.status,
            }
        except Exception:
            return {"exists": False, "running": False, "status": "stopped"}

    async def stop_container(self, container_ref: str, timeout: int = 10) -> bool:
        """Stop a container if it is running."""
        if not self.client:
            return False
        name = self._resolve_live_name(container_ref)
        try:
            loop = asyncio.get_running_loop()
            try:
                container = await loop.run_in_executor(None, self.client.containers.get, name)
            except Exception as e:
                if "404" in str(e) or "NotFound" in type(e).__name__:
                    return True
                raise e

            if container.status == "running":
                logger.info(f"Stopping container: {name}")
                await loop.run_in_executor(None, lambda: container.stop(timeout=timeout))
                logger.info(f"Container stopped: {name}")
            return True
        except Exception as e:
            logger.debug(f"Stop container {name} notice: {e}")
            return False
        finally:
            self.invalidate_discovery()

    async def start_container(self, container_ref: str) -> bool:
        """Start an existing container."""
        if not self.client:
            return False
        name = self._resolve_live_name(container_ref)
        try:
            loop = asyncio.get_running_loop()
            container = await loop.run_in_executor(None, self.client.containers.get, name)
            if container.status != "running":
                logger.info(f"Starting container: {name}")
                await loop.run_in_executor(None, container.start)
                logger.info(f"Container started: {name}")
            return True
        except Exception as e:
            logger.warning(f"Failed to start container {name}: {e}")
            return False
        finally:
            self.invalidate_discovery()

    @property
    def compose_project(self) -> Optional[str]:
        return self._compose_project

    @staticmethod
    def get_vram_usage() -> Dict[str, float]:
        """Fetch current VRAM usage from nvidia-smi."""
        if not shutil.which("nvidia-smi"):
            return {"total_mb": 4096.0, "used_mb": 0.0, "free_mb": 4096.0, "utilization_pct": 0.0, "gpu_name": None}

        try:
            cmd = ["nvidia-smi", "--query-gpu=name,memory.total,memory.used,memory.free", "--format=csv,noheader,nounits"]
            result = subprocess.run(cmd, capture_output=True, text=True, check=True)
            line = result.stdout.strip().split("\n")[0]
            parts = [p.strip() for p in line.split(",")]
            gpu_name = parts[0] if parts else None
            total, used, free = float(parts[1]), float(parts[2]), float(parts[3])
            pct = round((used / total) * 100, 1) if total > 0 else 0.0
            return {
                "total_mb": total,
                "used_mb": used,
                "free_mb": free,
                "utilization_pct": pct,
                "gpu_name": gpu_name,
            }
        except Exception as e:
            logger.debug(f"nvidia-smi call failed: {e}")
            return {"total_mb": 4096.0, "used_mb": 0.0, "free_mb": 4096.0, "utilization_pct": 0.0, "gpu_name": None}


docker_manager = DockerManager()
