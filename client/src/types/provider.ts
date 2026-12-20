export interface ModelCapabilities {
  model_id: string;
  provider: string;
  tier: "compact" | "standard" | "base_completion";
  supports_chat: boolean;
  supports_thinking: boolean;
  supports_vision: boolean;
  default_context_window: number;
  supported_think_levels: Array<"fast" | "low" | "medium" | "high">;
  default_think_level: "fast" | "low" | "medium" | "high";
  think_budgets: Record<string, number>;
  answer_reserve_tokens: number;
}

export interface ProviderStatus {
  name: string;
  display_name: string;
  status: "running" | "standby" | "offline";
  is_container: boolean;
  container_running: boolean;
  active_model?: string | null;
  active_capabilities?: ModelCapabilities | null;
  base_url: string;
  models_count: number;
  provider_mode?: "docker_managed" | "external_bridge";
  lifecycle_state?: "offline" | "starting" | "stopping" | "online" | "error";
  boot_progress?: number;
  boot_label?: string | null;
  last_error?: string | null;
  uptime_seconds?: number | null;
}

export interface ProviderLifecycleEvent {
  provider: string;
  stage: string;
  progress: number;
  label: string;
  lifecycle_state: "offline" | "starting" | "stopping" | "online" | "error";
  uptime_seconds?: number;
  error?: string;
}

export interface ModelInfo {
  id: string;
  name: string;
  provider: string;
  size_bytes?: number;
  format?: string;
  mmproj?: string | null;
  is_active: boolean;
  supports_vision?: boolean;
  context_length?: number | null;
  active_context_length?: number | null;
  architecture?: string | null;
  parameter_size?: string | null;
  quantization_level?: string | null;
  has_chat_template?: boolean;
  is_base_model?: boolean;
  capabilities?: ModelCapabilities | null;
}

export interface LoadedModelEntry {
  provider: string;
  model: string;
  vram_mb: number;
  loaded_at: number;
}

export interface VramStatus {
  gpu_name?: string | null;
  total_mb: number;
  used_mb: number;
  free_mb: number;
  utilization_pct: number;
  active_provider?: string | null;
  active_model?: string | null;
  loaded_models?: LoadedModelEntry[];
}

export interface LoadLifecycleProgress {
  step: "stopping_previous" | "starting_container" | "loading_weights_to_vram" | "ready" | "warning" | "error";
  message: string;
  provider?: string;
  model?: string;
  evicted?: string[];
}

export interface ComprehensiveHealthStatus {
  status: "healthy" | "degraded" | "down";
  online_count: number;
  total_count: number;
  vram: VramStatus;
  providers: ProviderStatus[];
}

export interface ModelHealthCheck {
  id: string;
  label: string;
  passed: boolean;
  skipped?: boolean;
  detail: string;
}

export interface ModelHealthReport {
  provider: string;
  model: string;
  healthy: boolean;
  score: string;
  passed: number;
  total: number;
  checks: ModelHealthCheck[];
  checked_at: number;
}
