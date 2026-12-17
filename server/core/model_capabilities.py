"""
Dynamic Model Capability Registry for Kultura.
Resolves per-model capabilities (tier, chat support, extended thinking support,
vision support, context window, and safe thinking token budgets) from engine metadata
and model-name heuristics across all providers.
"""

from dataclasses import asdict, dataclass
import re
from typing import Any, Dict, List, Literal, Optional


ModelTier = Literal["compact", "standard", "base_completion"]

DEFAULT_THINK_BUDGETS: Dict[str, int] = {
    "fast": 0,
    "low": 512,
    "medium": 1024,
    "high": 2048,
}

DEFAULT_ANSWER_RESERVE_TOKENS = 1024

_PARAM_RE = re.compile(r"(?:^|[-_:/\s])(?:e)?(\d+(?:\.\d+)?)\s*b(?:$|[-_.:/\s])", re.IGNORECASE)

_EMBED_HINTS = ("embed", "bge-", "nomic-embed", "mxbai-embed", "snowflake-arctic-embed", "e5-")
_THINKING_HINTS = (
    "qwen3",
    "qwen-3",
    "deepseek-r1",
    "deepseek_r1",
    "-r1",
    "_r1",
    "qwq",
    "thinking",
    "reasoning",
    "gemma4",
    "gemma-4",
    "gpt-oss",
    "o1-",
    "o3-",
)
_VISION_HINTS = (
    "vision",
    "-vl",
    "_vl",
    "vl-",
    "llava",
    "minicpm-v",
    "pixtral",
    "gemma4",
    "gemma-4",
    "moondream",
    "internvl",
    "qwen2-vl",
    "qwen2.5-vl",
    "multimodal",
)
_BASE_HINTS = ("-base", "_base", ".base", "-pt", "_pt")


@dataclass
class ModelCapabilities:
    model_id: str
    provider: str
    tier: ModelTier
    supports_chat: bool
    supports_thinking: bool
    supports_vision: bool
    default_context_window: int
    supported_think_levels: List[str]
    default_think_level: str
    think_budgets: Dict[str, int]
    answer_reserve_tokens: int = DEFAULT_ANSWER_RESERVE_TOKENS

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


def _parse_param_billions(model_id: str, parameter_size: Optional[str] = None) -> Optional[float]:
    for source in (parameter_size or "", model_id or ""):
        if not source:
            continue
        m = _PARAM_RE.search(source.lower())
        if m:
            try:
                return float(m.group(1))
            except ValueError:
                pass
        # Also handle compact tags like "2B" without separators in parameter_size
        if source == parameter_size:
            m2 = re.search(r"(\d+(?:\.\d+)?)\s*b", source.lower())
            if m2:
                try:
                    return float(m2.group(1))
                except ValueError:
                    pass
    return None


def resolve_model_capabilities(
    model_id: str,
    provider: str = "ollama",
    *,
    parameter_size: Optional[str] = None,
    architecture: Optional[str] = None,
    context_length: Optional[int] = None,
    active_context_length: Optional[int] = None,
    supports_vision: Optional[bool] = None,
    has_chat_template: Optional[bool] = None,
    is_base_model: Optional[bool] = None,
    engine_capabilities: Optional[List[str]] = None,
) -> ModelCapabilities:
    """Resolve a structured capability profile from engine metadata + model ID heuristics."""
    lowered = (model_id or "").lower()
    arch_low = (architecture or "").lower()
    caps_low = {str(c).lower() for c in (engine_capabilities or [])}

    is_embedding = any(tok in lowered for tok in _EMBED_HINTS)

    # 1. Chat template & base completion detection
    name_looks_base = any(tok in lowered for tok in _BASE_HINTS)
    inferred_base = bool(
        is_base_model
        or name_looks_base
        or (has_chat_template is False)
    )
    # Instruct/chat keywords explicitly override ambiguous filenames unless template is explicitly absent
    if any(tok in lowered for tok in ("instruct", "-it", "chat")) and has_chat_template is not False and not name_looks_base:
        inferred_base = False

    supports_chat = (not inferred_base) and (not is_embedding)

    # 2. Vision capability
    inferred_vision = bool(
        supports_vision
        or ("vision" in caps_low)
        or any(tok in lowered for tok in _VISION_HINTS)
        or ("vl" in arch_low)
    )

    # 3. Extended thinking capability
    inferred_thinking = False
    if supports_chat:
        if "thinking" in caps_low or "reasoning" in caps_low:
            inferred_thinking = True
        elif any(tok in lowered for tok in _THINKING_HINTS) or any(tok in arch_low for tok in ("qwen3", "gemma4")):
            inferred_thinking = True

    # 4. Tier & default thinking level
    param_b = _parse_param_billions(model_id, parameter_size)
    if not supports_chat:
        tier: ModelTier = "base_completion"
    elif param_b is not None and param_b < 4.0:
        tier = "compact"
    else:
        tier = "standard"

    if inferred_thinking:
        supported_think_levels = ["fast", "low", "medium", "high"]
        default_think_level = "low" if tier == "compact" else "medium"
    else:
        supported_think_levels = ["fast"]
        default_think_level = "fast"

    # 5. Context window
    ctx_window = active_context_length or context_length or (8192 if inferred_thinking else 4096)
    ctx_window = max(1024, int(ctx_window))

    return ModelCapabilities(
        model_id=model_id,
        provider=provider,
        tier=tier,
        supports_chat=supports_chat,
        supports_thinking=inferred_thinking,
        supports_vision=inferred_vision,
        default_context_window=ctx_window,
        supported_think_levels=supported_think_levels,
        default_think_level=default_think_level,
        think_budgets=dict(DEFAULT_THINK_BUDGETS),
        answer_reserve_tokens=DEFAULT_ANSWER_RESERVE_TOKENS,
    )


def enrich_model_info(
    model: Any,
    *,
    has_chat_template: Optional[bool] = None,
    is_base_model: Optional[bool] = None,
    engine_capabilities: Optional[List[str]] = None,
) -> Any:
    """Attach ModelCapabilitiesSchema and normalized flags to a ModelInfo instance."""
    from schemas.provider_schemas import ModelCapabilitiesSchema

    caps = resolve_model_capabilities(
        model_id=model.name or model.id,
        provider=model.provider,
        parameter_size=getattr(model, "parameter_size", None),
        architecture=getattr(model, "architecture", None),
        context_length=getattr(model, "context_length", None),
        active_context_length=getattr(model, "active_context_length", None),
        supports_vision=getattr(model, "supports_vision", None),
        has_chat_template=has_chat_template if has_chat_template is not None else getattr(model, "has_chat_template", None),
        is_base_model=is_base_model if is_base_model is not None else getattr(model, "is_base_model", None),
        engine_capabilities=engine_capabilities,
    )
    model.supports_vision = caps.supports_vision
    model.has_chat_template = caps.supports_chat
    model.is_base_model = caps.tier == "base_completion"
    model.capabilities = ModelCapabilitiesSchema(**caps.to_dict())
    return model
