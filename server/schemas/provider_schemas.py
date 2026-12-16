from typing import Optional, List
from pydantic import BaseModel, Field


class ModelInfo(BaseModel):
    id: str
    name: str
    provider: str
    size_bytes: Optional[int] = None
    format: Optional[str] = "gguf"
    mmproj: Optional[str] = None
    is_active: bool = False
    supports_vision: bool = False
    context_length: Optional[int] = None
    active_context_length: Optional[int] = None
    architecture: Optional[str] = None
    parameter_size: Optional[str] = None
    quantization_level: Optional[str] = None


class ProviderStatus(BaseModel):
    name: str
    display_name: str
    status: str  # "running" | "standby" | "offline"
    is_container: bool
    container_running: bool
    active_model: Optional[str] = None
    base_url: str
    models_count: int = 0
    provider_mode: str = "docker_managed"  # "docker_managed" | "external_bridge"
    lifecycle_state: str = "offline"  # "offline" | "starting" | "stopping" | "online" | "error"
    boot_progress: int = 0
    boot_label: Optional[str] = None
    last_error: Optional[str] = None
    uptime_seconds: Optional[int] = None


class LoadModelRequest(BaseModel):
    model: str
    mmproj: Optional[str] = None


class LoadedModelEntry(BaseModel):
    provider: str
    model: str
    vram_mb: float = 0.0
    loaded_at: float = 0.0


class VramStatus(BaseModel):
    gpu_name: Optional[str] = None
    total_mb: float = 4096.0
    used_mb: float = 0.0
    free_mb: float = 4096.0
    utilization_pct: float = 0.0
    active_provider: Optional[str] = None
    active_model: Optional[str] = None
    loaded_models: List[LoadedModelEntry] = Field(default_factory=list)
