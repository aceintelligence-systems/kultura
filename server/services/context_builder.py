"""
Kultura Multimodal Context Builder
Normalizes canonical message history across mid-conversation model switches:
- Enforces Sliding Vision Window (last 2 turns containing images keep payloads; older turns compacted)
- Converts image attachments cleanly to text markers on text-only models
- Hydrates stored normalized 1280px JPEG assets by image_id for lean PostgreSQL storage
"""

from typing import Any, Dict, List, Optional

from services.image_processor import load_inference_image_data_url


def is_image_attachment(att: Dict[str, Any]) -> bool:
    if not isinstance(att, dict):
        return False
    mime = str(att.get("type") or "").lower()
    data = str(att.get("data") or "")
    url = str(att.get("image_url") or "")
    return (
        mime.startswith("image/")
        or data.startswith("data:image")
        or bool(att.get("image_id"))
        or "/files/images/" in url
    )


def _hydrated_image_attachment(
    att: Dict[str, Any],
    user_id: Optional[str],
) -> Dict[str, Any]:
    image_id = att.get("image_id") or att.get("id")
    if user_id and image_id and (not att.get("data") or len(str(att.get("data"))) > 180000):
        norm_url = load_inference_image_data_url(str(user_id), str(image_id))
        if norm_url:
            return {**att, "data": norm_url, "type": "image/jpeg"}
    return att


def apply_sliding_vision_window(
    messages: List[Dict[str, Any]],
    target_supports_vision: bool,
    user_id: Optional[str] = None,
    max_vision_turns: int = 2,
) -> List[Dict[str, Any]]:
    """
    Preserve image payloads ONLY for the last `max_vision_turns` image-bearing turns
    when `target_supports_vision=True`. Convert older image turns (or all images on
    text-only models) into concise text markers to avoid KV-cache OOM or 400 errors.
    """
    image_turn_indices: List[int] = [
        idx
        for idx, msg in enumerate(messages)
        if any(is_image_attachment(a) for a in (msg.get("attachments") or []))
    ]
    keep_indices = (
        set(image_turn_indices[-max_vision_turns:])
        if (target_supports_vision and max_vision_turns > 0)
        else set()
    )

    normalized: List[Dict[str, Any]] = []
    for idx, msg in enumerate(messages):
        atts = msg.get("attachments") or []
        img_atts = [a for a in atts if is_image_attachment(a)]
        if not img_atts:
            normalized.append(msg)
            continue

        non_img = [a for a in atts if not is_image_attachment(a)]
        if not target_supports_vision:
            notes = [f"[User attached image: {a.get('name', 'image.jpg')}]" for a in img_atts]
            combined = f"{msg.get('content', '')}\n{' '.join(notes)}".strip()
            normalized.append({**msg, "content": combined, "attachments": non_img or None})
            continue

        if idx not in keep_indices:
            notes = [f"[Earlier image: {a.get('name', 'image.jpg')}]" for a in img_atts]
            combined = f"{msg.get('content', '')}\n{' '.join(notes)}".strip()
            normalized.append({**msg, "content": combined, "attachments": non_img or None})
            continue

        hydrated = [_hydrated_image_attachment(a, user_id) for a in img_atts]
        normalized.append({**msg, "attachments": non_img + hydrated})

    return normalized
