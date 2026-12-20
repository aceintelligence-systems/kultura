"""
Kultura OOM Classification & Fallback Ladder.

When GPU VRAM is exhausted while loading or running a quantized GGUF model,
classify the failure as an OOM and plan an ordered fallback:

    q4_k_m -> q4_k_s -> q4_0 -> q3_k_m -> q2_k -> CPU offload (gpu_layers=0)

Quant variants are only proposed if they actually exist in the provider's
model catalog; CPU offload is always the final rung of the ladder.
"""

from __future__ import annotations

import re
from typing import Any, Dict, Iterable, List, Optional

# Ordered from highest memory footprint to lowest.
QUANT_LADDER: tuple[str, ...] = (
    "f16",
    "bf16",
    "q8_0",
    "q6_k",
    "q5_k_m",
    "q5_k_s",
    "q4_k_m",
    "q4_k_s",
    "q4_0",
    "q3_k_m",
    "q3_k_s",
    "q2_k",
)

# Requirement ladder fallback paths when the current quant is unspecified.
DEFAULT_FALLBACK_LADDER: tuple[str, ...] = ("q4_k_m", "q4_0", "cpu_offload")

_QUANT_RE = re.compile(
    r"(?i)(?:^|[-_.\s/])((?:iq|q)\d(?:_[a-z0-9]+)*|f16|bf16)(?=$|[-_.\s/])"
)

_OOM_PATTERNS = (
    "out of memory",
    "outofmemory",
    "cuda error: out of memory",
    "cuda_error_out_of_memory",
    "cublas_status_alloc_failed",
    "failed to allocate",
    "cannot allocate memory",
    "insufficient memory",
    "not enough memory",
    "ggml_cuda_init: failed",
    "ggml_backend_cuda_buffer_type_alloc_buffer",
    "allocate_buffer",
    "cuda malloc failed",
    "cuMemAlloc failed",
    "vram exhausted",
    "oom",
)


class InferenceOomError(RuntimeError):
    """Raised/translated when the inference engine runs out of GPU memory."""


def is_oom_error(error: Any) -> bool:
    """Return True if an exception or error string represents a GPU OOM."""
    if error is None:
        return False
    if isinstance(error, InferenceOomError):
        return True
    text = str(error).lower()
    if not text:
        return False
    # Avoid matching substrings like "room" for the short "oom" token.
    for pat in _OOM_PATTERNS:
        if pat == "oom":
            if re.search(r"\boom\b", text):
                return True
        elif pat in text:
            return True
    return False


def classify_inference_error(error: Any) -> Optional[str]:
    """Return a machine-readable error class for known inference failures."""
    if is_oom_error(error):
        return "gpu_oom"
    return None


def detect_quant(model_name: str) -> Optional[str]:
    if not model_name:
        return None
    match = _QUANT_RE.search(str(model_name))
    return match.group(1).lower() if match else None


def next_quant_variants(current_quant: Optional[str]) -> List[str]:
    """Return quant variants lower on the memory ladder than `current_quant`."""
    if not current_quant:
        return list(DEFAULT_FALLBACK_LADDER[:-1])
    q = current_quant.lower()
    if q in QUANT_LADDER:
        idx = QUANT_LADDER.index(q)
        later = list(QUANT_LADDER[idx + 1:])
        # Keep the canonical ladder's q4_0 always visible when relevant.
        if q in ("q4_k_m", "q4_k_s") and "q4_0" not in later:
            later.insert(0, "q4_0")
        return later
    # Unknown quant: try the standard low-memory variants.
    return ["q4_0", "q3_k_m", "q2_k"]


def _replace_quant(model_name: str, new_quant: str) -> Optional[str]:
    match = _QUANT_RE.search(str(model_name))
    if not match:
        return None
    start, end = match.span(1)
    return model_name[:start] + new_quant + model_name[end:]


def find_model_fallbacks(model_name: str, available_models: Iterable[str]) -> List[Dict[str, str]]:
    """Find existing quant-downgrade model files/tags for `model_name`."""
    available = [str(m) for m in available_models if m]
    if not model_name or not available:
        return []
    avail_by_lower = {m.lower(): m for m in available}
    current_quant = detect_quant(model_name)
    results: List[Dict[str, str]] = []
    seen = {model_name}
    for q in next_quant_variants(current_quant):
        candidate = _replace_quant(model_name, q)
        if not candidate:
            # Quant tag absent from name (e.g. Ollama `llama3:8b`); try suffix variant.
            candidate = f"{model_name}:{q}"
        actual = avail_by_lower.get(candidate.lower())
        if actual and actual not in seen:
            seen.add(actual)
            results.append({
                "action": "switch_quant",
                "quant": q,
                "model": actual,
                "from_quant": current_quant or "",
            })
    return results


def plan_oom_fallbacks(model_name: str, available_models: Iterable[str] = ()) -> List[Dict[str, Any]]:
    """Return an ordered OOM fallback plan ending with CPU offload."""
    plan: List[Dict[str, Any]] = list(find_model_fallbacks(model_name, available_models))
    plan.append({
        "action": "cpu_offload",
        "quant": "cpu_offload",
        "gpu_layers": 0,
        "model": model_name,
    })
    return plan


def format_oom_message(
    provider_name: str,
    model_name: str,
    available_models: Iterable[str] = (),
) -> str:
    """Human-friendly actionable OOM error with explicit fallback ladder."""
    current_quant = detect_quant(model_name)
    plan = plan_oom_fallbacks(model_name, available_models)
    steps = [current_quant or "current model"]
    for step in plan:
        if step["action"] == "switch_quant":
            steps.append(f"{step['quant']} ({step['model']})")
        else:
            steps.append("CPU offload (gpu_layers=0)")
    ladder = " -> ".join(steps)
    return (
        f"[GPU Out of Memory: {provider_name} could not fit '{model_name}' in VRAM. "
        f"Fallback ladder: {ladder}. Free VRAM, pick a smaller quantization, "
        "or retry with CPU offload.]"
    )
