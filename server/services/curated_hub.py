"""
Kultura Curated Multi-Modal Model Hub Helper
Provides an offline-resilient, verified catalog across LLM, Code, Vision/Image,
Audio/Voice, and Video models (GGUF, Safetensors, Diffusers, ONNX) and hardware VRAM fit tiers.
"""

import json
import logging
from pathlib import Path
from typing import Any, Dict, List, Optional

from schemas.hub_schemas import HubModelDetails, HubModelFile, HubModelSearchItem

logger = logging.getLogger("kultura.curated_hub")

CURATED_CATALOG_PATH = Path(__file__).resolve().parent.parent / "data" / "curated_models.json"


def _format_bytes(num_bytes: int) -> str:
    if num_bytes <= 0:
        return "0 MB"
    mb = num_bytes / (1024 * 1024)
    if mb >= 1024:
        return f"{mb / 1024:.2f} GB"
    return f"{mb:.1f} MB"


def compute_vram_tier(estimated_vram_gb: Optional[float], total_vram_mb: float) -> str:
    gpu_gb = max(1.0, (total_vram_mb or 4096.0) / 1024.0)
    if estimated_vram_gb is None:
        return "tight"
    if estimated_vram_gb <= gpu_gb * 0.90:
        return "fits"
    if estimated_vram_gb <= gpu_gb * 1.35:
        return "tight"
    return "exceeds"


def _load_raw_curated() -> List[Dict[str, Any]]:
    try:
        data = json.loads(CURATED_CATALOG_PATH.read_text(encoding="utf-8"))
        return data if isinstance(data, list) else []
    except Exception as exc:
        logger.warning("Failed to load curated_models.json: %s", exc)
        return []


def search_curated_models(
    q: Optional[str] = None,
    category: Optional[str] = None,
    sort: str = "downloads",
    total_vram_mb: float = 4096.0,
) -> List[HubModelSearchItem]:
    raw_entries = _load_raw_curated()
    clean_q = (q or "").strip().lower()
    cat = (category or "all").strip().lower()

    results: List[HubModelSearchItem] = []
    for entry in raw_entries:
        entry_cat = str(entry.get("category") or "text-generation").lower()
        if cat and cat != "all" and entry_cat != cat:
            continue

        if clean_q:
            haystack = " ".join(
                [
                    str(entry.get("id", "")),
                    str(entry.get("name", "")),
                    str(entry.get("author", "")),
                    str(entry.get("description", "")),
                    str(entry.get("weights_format", "")),
                    " ".join(entry.get("tags", [])),
                ]
            ).lower()
            if clean_q not in haystack:
                continue

        est_gb = entry.get("estimated_vram_gb")
        if est_gb is None and entry.get("param_size_b"):
            est_gb = round(float(entry["param_size_b"]) * 0.72, 1)

        files = entry.get("files") or []
        gguf_count = sum(1 for f in files if str(f.get("filename", "")).lower().endswith(".gguf"))

        results.append(
            HubModelSearchItem(
                id=entry["id"],
                author=entry["author"],
                name=entry["name"],
                downloads=int(entry.get("downloads", 0)),
                likes=int(entry.get("likes", 0)),
                tags=list(entry.get("tags", [])),
                architecture=entry.get("architecture"),
                context_length=entry.get("context_length"),
                total_params_formatted=entry.get("total_params_formatted"),
                param_size_b=entry.get("param_size_b"),
                gguf_count=gguf_count or len(files),
                last_modified=entry.get("last_modified"),
                description=entry.get("description"),
                pipeline_tag=entry.get("pipeline_tag"),
                estimated_vram_gb=est_gb,
                weights_format=entry.get("weights_format") or "GGUF",
                vram_tier=compute_vram_tier(est_gb, total_vram_mb),
                category=entry_cat,
                is_curated=True,
            )
        )

    if sort == "likes":
        results.sort(key=lambda x: x.likes, reverse=True)
    elif sort == "lastModified":
        results.sort(key=lambda x: x.last_modified or "", reverse=True)
    else:
        results.sort(key=lambda x: x.downloads, reverse=True)
    return results


def get_curated_model_details(repo_id: str, total_vram_mb: float = 4096.0) -> Optional[HubModelDetails]:
    for entry in _load_raw_curated():
        if entry.get("id", "").lower() != repo_id.lower():
            continue
        hub_files: List[HubModelFile] = []
        for f in entry.get("files", []):
            size_bytes = int(f.get("size_bytes", 0))
            vram_est_mb = round((size_bytes / (1024 * 1024)) * 1.15, 1)
            if vram_est_mb <= total_vram_mb * 0.85:
                vram_fit = "fits"
            elif vram_est_mb <= total_vram_mb * 1.15:
                vram_fit = "tight"
            else:
                vram_fit = "too_large"
            fname = f.get("filename", "model.safetensors")
            hub_files.append(
                HubModelFile(
                    filename=fname,
                    size_bytes=size_bytes,
                    size_formatted=_format_bytes(size_bytes),
                    quant=f.get("quant", "FP16"),
                    vram_estimate_mb=vram_est_mb,
                    vram_fit=vram_fit,
                    download_url=f"https://huggingface.co/{entry['id']}/resolve/main/{fname}",
                    weights_format=f.get("weights_format") or entry.get("weights_format") or "GGUF",
                )
            )
        return HubModelDetails(
            id=entry["id"],
            author=entry["author"],
            name=entry["name"],
            downloads=int(entry.get("downloads", 0)),
            likes=int(entry.get("likes", 0)),
            tags=list(entry.get("tags", [])),
            architecture=entry.get("architecture"),
            context_length=entry.get("context_length"),
            total_params_formatted=entry.get("total_params_formatted"),
            pipeline_tag=entry.get("pipeline_tag"),
            weights_format=entry.get("weights_format") or "GGUF",
            description=entry.get("description"),
            files=hub_files,
        )
    return None
