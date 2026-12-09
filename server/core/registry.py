"""
Kultura Provider Registry — Single Source of Truth
Every inference provider's identity (display name, Docker compose service/container,
port, health probe, API shape) is defined exactly once here. No other module may
define a provider display-name map, a docker-managed-provider set, or a container
name literal — they import from this file instead.
"""

from dataclasses import dataclass
from typing import Dict, List, Literal, Optional

ProviderKind = Literal["docker", "external"]
ApiStyle = Literal["ollama", "openai"]


@dataclass(frozen=True)
class ProviderSpec:
    id: str
    display_name: str
    kind: ProviderKind
    compose_service: Optional[str]  # com.docker.compose.service label value
    container_name: Optional[str]  # explicit docker-compose container_name, docker-managed only
    default_port: int
    health_path: str
    api_style: ApiStyle
    supports_vision_by_default: bool
    bridge_hint: Optional[str] = None  # shown when an external bridge provider is offline


PROVIDER_REGISTRY: Dict[str, ProviderSpec] = {
    "ollama": ProviderSpec(
        id="ollama", display_name="Ollama", kind="docker",
        compose_service="ollama", container_name="kultura-ollama",
        default_port=11434, health_path="/api/version",
        api_style="ollama", supports_vision_by_default=False,
    ),
    "llamacpp": ProviderSpec(
        id="llamacpp", display_name="llama.cpp", kind="docker",
        compose_service="llamacpp", container_name="kultura-llamacpp",
        default_port=8080, health_path="/health",
        api_style="openai", supports_vision_by_default=True,
    ),
    "koboldcpp": ProviderSpec(
        id="koboldcpp", display_name="KoboldCpp", kind="docker",
        compose_service="koboldcpp", container_name="kultura-koboldcpp",
        default_port=5001, health_path="/api/v1/model",
        api_style="openai", supports_vision_by_default=True,
    ),
    "lmstudio": ProviderSpec(
        id="lmstudio", display_name="LM Studio", kind="external",
        compose_service=None, container_name=None,
        default_port=1234, health_path="/v1/models",
        api_style="openai", supports_vision_by_default=True,
        bridge_hint="Start LM Studio Local Server on port 1234 with CORS enabled.",
    ),
    "jan": ProviderSpec(
        id="jan", display_name="Jan", kind="external",
        compose_service=None, container_name=None,
        default_port=1337, health_path="/v1/models",
        api_style="openai", supports_vision_by_default=True,
        bridge_hint="Start Jan Local API Server on port 1337.",
    ),
}


def get_provider(provider_id: str) -> ProviderSpec:
    try:
        return PROVIDER_REGISTRY[provider_id]
    except KeyError:
        raise ValueError(
            f"Unknown provider '{provider_id}'. Supported: {list(PROVIDER_REGISTRY)}"
        ) from None


def is_docker_provider(provider_id: str) -> bool:
    spec = PROVIDER_REGISTRY.get(provider_id)
    return bool(spec and spec.kind == "docker")


def get_display_name(provider_id: str) -> str:
    spec = PROVIDER_REGISTRY.get(provider_id)
    return spec.display_name if spec else provider_id


def list_providers() -> List[ProviderSpec]:
    return list(PROVIDER_REGISTRY.values())


def list_docker_providers() -> List[ProviderSpec]:
    return [s for s in PROVIDER_REGISTRY.values() if s.kind == "docker"]
