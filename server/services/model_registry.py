"""Curated ModelRegistry with hardware-aware suggestion ranking."""
from __future__ import annotations

from typing import Any, Dict, List, Optional

MODEL_REGISTRY: List[Dict[str, Any]] = [
    {
        "id": "Qwen/Qwen2.5-Coder-1.5B-Instruct-GGUF",
        "backend": "llamacpp",
        "vram_required_gb": 1.4,
        "ram_required_gb": 2.5,
        "disk_required_gb": 1.2,
        "category": "code",
        "quant": "Q4_K_M",
        "description": "Fast 1.5B code-instruct model; fits comfortably in 4GB VRAM.",
        "instruct": True,
    },
    {
        "id": "Qwen/Qwen3.5-2B-Vision-GGUF",
        "backend": "llamacpp",
        "vram_required_gb": 2.1,
        "ram_required_gb": 3.5,
        "disk_required_gb": 1.8,
        "category": "vision",
        "quant": "Q4_K_M",
        "description": "Compact multimodal vision + chat model for 4GB GPUs.",
        "instruct": True,
    },
    {
        "id": "Qwen/Qwen3.5-4B-Instruct",
        "backend": "ollama",
        "vram_required_gb": 3.2,
        "ram_required_gb": 5.0,
        "disk_required_gb": 2.8,
        "category": "chat",
        "quant": "Q4_K_M",
        "description": "Balanced 4B instruct model with strong reasoning and chat.",
        "instruct": True,
    },
    {
        "id": "sentence-transformers/all-MiniLM-L6-v2",
        "backend": "llamacpp",
        "vram_required_gb": 0.3,
        "ram_required_gb": 0.5,
        "disk_required_gb": 0.1,
        "category": "embedding",
        "quant": "FP16",
        "description": "Ultra-lightweight 22M sentence embedding model (~0.3GB).",
        "instruct": False,
    },
    {
        "id": "BAAI/bge-small-en-v1.5",
        "backend": "llamacpp",
        "vram_required_gb": 0.4,
        "ram_required_gb": 0.6,
        "disk_required_gb": 0.15,
        "category": "embedding",
        "quant": "FP16",
        "description": "Compact 33M English embedding model for fast RAG.",
        "instruct": False,
    },
    {
        "id": "BAAI/bge-m3",
        "backend": "llamacpp",
        "vram_required_gb": 1.5,
        "ram_required_gb": 2.5,
        "disk_required_gb": 1.2,
        "category": "embedding",
        "quant": "FP16",
        "description": "Multilingual 560M dense+sparse embedding model.",
        "instruct": False,
    },
    {
        "id": "openai-community/gpt2",
        "backend": "llamacpp",
        "vram_required_gb": 0.5,
        "ram_required_gb": 1.0,
        "disk_required_gb": 0.5,
        "category": "chat",
        "quant": "FP16",
        "description": "Classic 124M base language model (~0.5GB).",
        "instruct": False,
    },
    {
        "id": "google-bert/bert-base-uncased",
        "backend": "llamacpp",
        "vram_required_gb": 0.5,
        "ram_required_gb": 1.0,
        "disk_required_gb": 0.45,
        "category": "embedding",
        "quant": "FP16",
        "description": "110M encoder model for classification and embeddings.",
        "instruct": False,
    },
    {
        "id": "amazon/chronos-2",
        "backend": "llamacpp",
        "vram_required_gb": 0.8,
        "ram_required_gb": 1.5,
        "disk_required_gb": 0.6,
        "category": "chat",
        "quant": "FP16",
        "description": "Time-series forecasting foundation model.",
        "instruct": False,
    },
    {
        "id": "argmaxinc/whisperkit-coreml",
        "backend": "llamacpp",
        "vram_required_gb": 1.2,
        "ram_required_gb": 2.0,
        "disk_required_gb": 1.0,
        "category": "vision",
        "quant": "FP16",
        "description": "Speech recognition / audio transcription model.",
        "instruct": False,
    },
    {
        "id": "facebook/wav2vec2-base-960h",
        "backend": "llamacpp",
        "vram_required_gb": 0.6,
        "ram_required_gb": 1.2,
        "disk_required_gb": 0.4,
        "category": "vision",
        "quant": "FP16",
        "description": "Self-supervised speech representation model.",
        "instruct": False,
    },
    {
        "id": "Qwen/Qwen4-35B-A3B-GGUF",
        "backend": "llamacpp",
        "vram_required_gb": 25.0,
        "ram_required_gb": 32.0,
        "disk_required_gb": 22.0,
        "category": "chat",
        "quant": "Q4_K_M",
        "description": "35B MoE model — exceeds 4GB VRAM; requires high-VRAM GPU or 32GB+ RAM.",
        "instruct": True,
    },
    {
        "id": "MiniMaxAI/MiniMax-H3",
        "backend": "ollama",
        "vram_required_gb": 18.0,
        "ram_required_gb": 24.0,
        "disk_required_gb": 16.0,
        "category": "chat",
        "quant": "Q4_K_M",
        "description": "Large reasoning model — exceeds 4GB VRAM.",
        "instruct": True,
    },
    {
        "id": "Wan-AI/Wan2.2",
        "backend": "llamacpp",
        "vram_required_gb": 16.0,
        "ram_required_gb": 24.0,
        "disk_required_gb": 14.0,
        "category": "vision",
        "quant": "FP16",
        "description": "Video generation model — exceeds 4GB VRAM.",
        "instruct": False,
    },
    {
        "id": "Tongyi-MAI/Z-Image-Turbo",
        "backend": "llamacpp",
        "vram_required_gb": 8.5,
        "ram_required_gb": 16.0,
        "disk_required_gb": 7.5,
        "category": "vision",
        "quant": "FP16",
        "description": "Fast image generation model — exceeds 4GB VRAM.",
        "instruct": False,
    },
]


def suggest_models(
    hardware: Dict[str, Any],
    category: Optional[str] = None,
) -> Dict[str, Any]:
    """Rank registry models against detected hardware."""
    total_vram = float(hardware.get("total_vram_gb") or 0.0)
    has_gpu = bool(hardware.get("has_gpu"))
    ram_free = float((hardware.get("ram") or {}).get("free_gb") or 0.0)
    ram_total = float((hardware.get("ram") or {}).get("total_gb") or 0.0)
    ram_budget = max(ram_free, ram_total * 0.75)

    candidates = MODEL_REGISTRY
    if category and category != "all":
        filtered = [m for m in candidates if m["category"] == category]
        if filtered:
            candidates = filtered

    annotated: List[Dict[str, Any]] = []
    for m in candidates:
        fits_gpu = has_gpu and (m["vram_required_gb"] <= total_vram)
        fits_cpu = m["ram_required_gb"] <= ram_budget if ram_budget > 0 else m["vram_required_gb"] <= 2.0
        fits = fits_gpu or (not has_gpu and fits_cpu)
        annotated.append(
            {
                **m,
                "fits": fits,
                "fits_gpu": fits_gpu,
                "exceeds_vram": has_gpu and (m["vram_required_gb"] > total_vram),
            }
        )

    # Sort: GPU-fitting first (highest VRAM = highest quality), then CPU-fitting, then rest
    annotated.sort(
        key=lambda x: (
            1 if x["fits_gpu"] else (0 if x["fits"] else -1),
            x["vram_required_gb"] if x["fits"] else -x["vram_required_gb"],
        ),
        reverse=True,
    )

    reason: Optional[str] = None
    if not has_gpu:
        reason = "No GPU detected — showing CPU-friendly models ranked by RAM fit."
    elif not any(m["fits_gpu"] for m in annotated):
        reason = f"No models in this category fit {total_vram:.1f} GB VRAM — showing smallest fallback options."

    return {
        "suggestions": annotated,
        "total_vram_gb": total_vram,
        "has_gpu": has_gpu,
        "reason": reason,
    }
