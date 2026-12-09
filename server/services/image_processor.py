"""
Kultura Image Preprocessing Pipeline
Validates, EXIF-transposes, composites transparency onto #FFFFFF RGB,
downscales proportionally with LANCZOS, and stores both display/lightbox
(max 1600px) and inference-ready (max 1280px) assets per tenant.
"""

import base64
import hashlib
import io
import json
import math
import os
import re
import uuid
from pathlib import Path
from typing import Any, Dict, Optional, Tuple

from fastapi import HTTPException
from PIL import Image, ImageOps

ALLOWED_IMAGE_MIME_TYPES = {"image/jpeg", "image/png", "image/webp", "image/gif"}
MAX_IMAGE_BYTES = 10 * 1024 * 1024  # 10 MB
MAX_IMAGES_PER_MESSAGE = 4
DISPLAY_MAX_EDGE = 1600
INFERENCE_MAX_EDGE = 1280
SAFE_IMAGE_ID_RE = re.compile(r"^[a-f0-9-]{8,64}$")


def get_image_storage_root() -> Path:
    data_root = Path("/data/uploads")
    try:
        data_root.mkdir(parents=True, exist_ok=True)
        if os.access(data_root, os.W_OK):
            return data_root
    except OSError:
        pass
    fallback = Path(os.getcwd()) / "uploads"
    fallback.mkdir(parents=True, exist_ok=True)
    return fallback


def _validate_image_magic(raw_bytes: bytes, content_type: str) -> None:
    if len(raw_bytes) < 12:
        raise HTTPException(status_code=400, detail="Uploaded image file is empty or truncated.")
    if content_type not in ALLOWED_IMAGE_MIME_TYPES:
        raise HTTPException(
            status_code=415,
            detail="Unsupported image format. Allowed: JPEG, PNG, WebP, GIF.",
        )
    if content_type == "image/jpeg" and not raw_bytes.startswith(b"\xff\xd8\xff"):
        raise HTTPException(status_code=415, detail="File signature does not match JPEG.")
    if content_type == "image/png" and not raw_bytes.startswith(b"\x89PNG\r\n\x1a\n"):
        raise HTTPException(status_code=415, detail="File signature does not match PNG.")
    if content_type == "image/gif" and not (
        raw_bytes.startswith(b"GIF87a") or raw_bytes.startswith(b"GIF89a")
    ):
        raise HTTPException(status_code=415, detail="File signature does not match GIF.")
    if content_type == "image/webp" and not (
        raw_bytes.startswith(b"RIFF") and raw_bytes[8:12] == b"WEBP"
    ):
        raise HTTPException(status_code=415, detail="File signature does not match WebP.")


def _to_white_background_rgb(img: Image.Image) -> Image.Image:
    """Normalize palette, RGBA, LA, and CMYK modes onto crisp #FFFFFF RGB."""
    if img.mode == "P":
        img = img.convert("RGBA") if "transparency" in img.info else img.convert("RGB")
    if img.mode in ("RGBA", "LA", "PA"):
        rgba = img.convert("RGBA")
        canvas = Image.new("RGB", rgba.size, (255, 255, 255))
        canvas.paste(rgba, mask=rgba.split()[3])
        return canvas
    if img.mode != "RGB":
        return img.convert("RGB")
    return img


def _resize_proportional(img: Image.Image, max_edge: int) -> Image.Image:
    w, h = img.size
    if max(w, h) <= max_edge:
        return img.copy()
    scale = max_edge / float(max(w, h))
    new_w = max(1, int(round(w * scale)))
    new_h = max(1, int(round(h * scale)))
    return img.resize((new_w, new_h), Image.Resampling.LANCZOS)


def process_and_store_image(
    raw_bytes: bytes,
    filename: str,
    content_type: str,
    user_id: str,
) -> Dict[str, Any]:
    """Validate, transpose, normalize, resize, and store display + inference assets."""
    if len(raw_bytes) > MAX_IMAGE_BYTES:
        raise HTTPException(
            status_code=413,
            detail="Image exceeds the 10 MB upload limit.",
        )
    _validate_image_magic(raw_bytes, (content_type or "").lower().strip())

    try:
        with Image.open(io.BytesIO(raw_bytes)) as opened:
            opened.load()
            transposed = ImageOps.exif_transpose(opened)
            rgb_img = _to_white_background_rgb(transposed)
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Invalid or corrupted image: {exc}")

    display_img = _resize_proportional(rgb_img, DISPLAY_MAX_EDGE)
    inference_img = _resize_proportional(rgb_img, INFERENCE_MAX_EDGE)

    disp_buf = io.BytesIO()
    display_mime = "image/webp"
    display_ext = "webp"
    try:
        display_img.save(disp_buf, format="WEBP", quality=90)
    except Exception:
        disp_buf = io.BytesIO()
        display_img.save(disp_buf, format="JPEG", quality=90, optimize=True)
        display_mime = "image/jpeg"
        display_ext = "jpg"
    display_bytes = disp_buf.getvalue()

    inf_buf = io.BytesIO()
    inference_img.save(inf_buf, format="JPEG", quality=85, optimize=True)
    inf_bytes = inf_buf.getvalue()

    inf_w, inf_h = inference_img.size
    disp_w, disp_h = display_img.size
    estimated_vision_tokens = max(1, math.ceil(inf_w / 28) * math.ceil(inf_h / 28))

    image_id = str(uuid.uuid4())
    safe_name = re.sub(r"[^a-zA-Z0-9._-]", "_", Path(filename or "image.png").name)[:120]
    root = get_image_storage_root()
    target_dir = root / str(user_id) / "images" / image_id
    target_dir.mkdir(parents=True, exist_ok=True)

    (target_dir / f"display.{display_ext}").write_bytes(display_bytes)
    (target_dir / "inference.jpg").write_bytes(inf_bytes)

    meta = {
        "image_id": image_id,
        "owner_id": str(user_id),
        "filename": safe_name,
        "display_ext": display_ext,
        "display_mime": display_mime,
        "width": inf_w,
        "height": inf_h,
        "display_width": disp_w,
        "display_height": disp_h,
        "estimated_vision_tokens": estimated_vision_tokens,
        "size_bytes": len(inf_bytes),
        "raw_sha256": hashlib.sha256(raw_bytes).hexdigest(),
    }
    (target_dir / "meta.json").write_text(json.dumps(meta))

    inference_b64 = base64.b64encode(inf_bytes).decode("ascii")
    return {
        "image_id": image_id,
        "id": image_id,
        "filename": safe_name,
        "name": safe_name,
        "type": "image/jpeg",
        "size": len(inf_bytes),
        "width": inf_w,
        "height": inf_h,
        "display_width": disp_w,
        "display_height": disp_h,
        "estimated_vision_tokens": estimated_vision_tokens,
        "image_url": f"/api/files/images/{image_id}?variant=display",
        "inference_data_url": f"data:image/jpeg;base64,{inference_b64}",
    }


def _resolve_user_image_dir(user_id: str, image_id: str) -> Path:
    if not SAFE_IMAGE_ID_RE.match(image_id or ""):
        raise HTTPException(status_code=400, detail="Invalid image identifier.")
    target_dir = get_image_storage_root() / str(user_id) / "images" / image_id
    meta_file = target_dir / "meta.json"
    if not meta_file.exists():
        raise HTTPException(status_code=404, detail="Image not found.")
    try:
        meta = json.loads(meta_file.read_text())
    except Exception:
        raise HTTPException(status_code=404, detail="Image metadata unreadable.")
    if str(meta.get("owner_id")) != str(user_id):
        raise HTTPException(status_code=403, detail="Access denied to requested image.")
    return target_dir


def load_stored_image_bytes(
    user_id: str,
    image_id: str,
    variant: str = "display",
) -> Tuple[bytes, str, str]:
    target_dir = _resolve_user_image_dir(user_id, image_id)
    meta = json.loads((target_dir / "meta.json").read_text())
    filename = str(meta.get("filename") or f"{image_id}.jpg")
    if variant == "inference":
        inf_path = target_dir / "inference.jpg"
        if not inf_path.exists():
            raise HTTPException(status_code=404, detail="Inference asset missing.")
        return inf_path.read_bytes(), "image/jpeg", filename
    ext = meta.get("display_ext", "webp")
    disp_path = target_dir / f"display.{ext}"
    if not disp_path.exists():
        inf_path = target_dir / "inference.jpg"
        if not inf_path.exists():
            raise HTTPException(status_code=404, detail="Display asset missing.")
        return inf_path.read_bytes(), "image/jpeg", filename
    return disp_path.read_bytes(), str(meta.get("display_mime", "image/webp")), filename


def load_inference_image_data_url(user_id: str, image_id: str) -> Optional[str]:
    try:
        raw, mime, _ = load_stored_image_bytes(user_id, image_id, variant="inference")
        return f"data:{mime};base64,{base64.b64encode(raw).decode('ascii')}"
    except Exception:
        return None
