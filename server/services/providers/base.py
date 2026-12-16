from abc import ABC, abstractmethod
from typing import List, Optional, AsyncGenerator, Dict, Any, Tuple
from schemas.provider_schemas import ModelInfo
from core.registry import get_provider, get_display_name, is_docker_provider


class BaseProvider(ABC):
    """Abstract base class for all inference engine adapters.

    display_name, is_container and container_name are derived from the single
    provider registry (core/registry.py) by `name` — subclasses never redefine them.
    """

    @property
    @abstractmethod
    def name(self) -> str:
        pass

    @property
    def display_name(self) -> str:
        return get_display_name(self.name)

    @property
    def is_container(self) -> bool:
        return is_docker_provider(self.name)

    @property
    def container_name(self) -> Optional[str]:
        if not self.is_container:
            return None
        return get_provider(self.name).container_name

    @abstractmethod
    def get_base_url(self) -> str:
        pass

    @abstractmethod
    async def check_health(self) -> bool:
        """Return True if the service endpoint is currently reachable."""
        pass

    @abstractmethod
    async def list_models(self) -> List[ModelInfo]:
        """List available models for this provider."""
        pass

    @abstractmethod
    async def unload(self, model: Optional[str] = None) -> bool:
        """Evict model from VRAM and free GPU memory."""
        pass

    async def start_runtime(self) -> Tuple[bool, Optional[str]]:
        """Start the provider runtime (overridden by external host-bridge providers)."""
        return True, None

    async def stop_runtime(self) -> bool:
        """Stop the provider runtime (Docker providers stop via unload)."""
        return await self.unload()

    @abstractmethod
    async def load(self, model: str, mmproj: Optional[str] = None) -> AsyncGenerator[Dict[str, str], None]:
        """Stream progress steps while loading the model."""
        yield {"step": "ready", "message": "Ready"}

    @abstractmethod
    async def chat_completion_stream(self, payload: Dict[str, Any]) -> AsyncGenerator[str, None]:
        """Stream raw chunks from the inference engine."""
        yield ""
