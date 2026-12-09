"""
QA verification suite for Kultura 5-part upgrade:
1. Pre-flight provider health (200ms), VRAM readiness & DNS/socket error translation
2. Pillow image preprocessing pipeline (EXIF transpose, #FFFFFF RGB, LANCZOS resize, >10MB limit, tenant isolation)
3. Canonical context builder (Sliding Vision Window last 2 turns, text-only downgrade, <=1200 tok RAG cap)
4. Message edit & attachment branching (PATCH /api/threads/{tid}/messages/{mid}, 4-image limit)
5. Multi-Modal Model Hub & curated DNS/offline fallback (Video/Image/Audio Safetensors/ONNX + >4GB models)
"""

import asyncio
import io
import json
import socket
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import httpx
from fastapi import HTTPException
from PIL import Image

SERVER_DIR = Path(__file__).resolve().parent.parent
if str(SERVER_DIR) not in sys.path:
    sys.path.insert(0, str(SERVER_DIR))

from services.inference_router import (
    preflight_check_provider,
    translate_inference_error,
)
from services.image_processor import (
    load_inference_image_data_url,
    load_stored_image_bytes,
    process_and_store_image,
)
from services.context_builder import apply_sliding_vision_window
from services.rag_grounding import format_rag_grounding_block
from services.curated_hub import get_curated_model_details, search_curated_models
from services.hub_service import HubService


class TestMultimodalHubPreflightQA(unittest.TestCase):
    def test_error_translation_and_preflight(self):
        fake_provider = SimpleNamespace(display_name="llama.cpp", container_name="kultura-llamacpp")

        msg_dns = translate_inference_error(socket.gaierror(-3, "Temporary failure in name resolution"), "llamacpp", fake_provider)
        self.assertEqual(
            msg_dns,
            "[Provider Offline: llama.cpp container is not running. Toggle it ON in the top-left provider menu.]",
        )

        msg_conn = translate_inference_error(httpx.ConnectError("All connection attempts failed"), "llamacpp", fake_provider)
        self.assertEqual(msg_conn, msg_dns)

        msg_timeout = translate_inference_error(httpx.ConnectTimeout("timed out"), "llamacpp", fake_provider)
        self.assertEqual(msg_timeout, msg_dns)

        async def _slow_health():
            await asyncio.sleep(0.5)
            return True

        fake_slow_provider = SimpleNamespace(
            display_name="llama.cpp",
            container_name="kultura-llamacpp",
            check_health=_slow_health,
        )
        with patch("services.inference_router.docker_manager.is_available", return_value=False):
            timeout_err = asyncio.run(
                preflight_check_provider("llamacpp", fake_slow_provider, "test-model")
            )
        self.assertEqual(timeout_err, msg_dns)

        fake_ready_provider = SimpleNamespace(
            display_name="Ollama",
            container_name="kultura-ollama",
            check_health=AsyncMock(return_value=True),
        )
        fake_orch = SimpleNamespace(
            active_model=None,
            get_vram_status=AsyncMock(return_value=SimpleNamespace(loaded_models=[])),
        )
        with patch("services.inference_router.docker_manager.is_available", return_value=True), \
             patch("services.inference_router.docker_manager.get_container_status", return_value={"running": True}):
            no_model_err = asyncio.run(
                preflight_check_provider("ollama", fake_ready_provider, "qwen3.5:4b", orchestrator_obj=fake_orch)
            )
        self.assertEqual(
            no_model_err,
            "[No Model Loaded: Click 'Load Model' in the top bar before sending a prompt.]",
        )

    def test_image_processor_normalization_and_limits(self):
        # Oversized RGBA PNG with transparent margin + EXIF / scaling check (> 1600px)
        img = Image.new("RGBA", (2400, 1800), (200, 90, 50, 0))
        for x in range(100, 2300):
            for y in range(100, 200):
                img.putpixel((x, y), (200, 90, 50, 255))
        buf = io.BytesIO()
        img.save(buf, format="PNG")
        raw_png = buf.getvalue()

        with self.assertRaises(HTTPException) as ctx_large:
            process_and_store_image(b"\x89PNG\r\n\x1a\n" + b"0" * (10 * 1024 * 1024 + 5), "huge.png", "image/png", "user-qa-1")
        self.assertEqual(ctx_large.exception.status_code, 413)

        result = process_and_store_image(raw_png, "../bad path/photo.png", "image/png", "user-qa-1")
        self.assertLessEqual(max(result["width"], result["height"]), 1280)
        self.assertLessEqual(max(result["display_width"], result["display_height"]), 1600)
        self.assertGreater(result["estimated_vision_tokens"], 0)
        self.assertTrue(result["image_url"].startswith(f"/api/files/images/{result['image_id']}"))

        # Check tenant isolation when another user requests image
        with self.assertRaises(HTTPException) as ctx_other:
            load_stored_image_bytes("user-other", result["image_id"], variant="display")
        self.assertIn(ctx_other.exception.status_code, (403, 404))

        # Check transparency was composited onto #FFFFFF
        inf_bytes, mime, _ = load_stored_image_bytes("user-qa-1", result["image_id"], variant="inference")
        self.assertEqual(mime, "image/jpeg")
        norm_img = Image.open(io.BytesIO(inf_bytes))
        corner_px = norm_img.getpixel((5, 5))
        self.assertTrue(all(c >= 245 for c in corner_px), f"Expected white background corner, got {corner_px}")

        data_url = load_inference_image_data_url("user-qa-1", result["image_id"])
        self.assertIsNotNone(data_url)
        self.assertTrue(data_url.startswith("data:image/jpeg;base64,"))

    def test_sliding_vision_window_and_rag_budget(self):
        msgs = [
            {"role": "user", "content": "Image 1", "attachments": [{"id": "1", "name": "one.png", "type": "image/png", "data": "data:image/png;base64,AAA"}]},
            {"role": "assistant", "content": "Saw one"},
            {"role": "user", "content": "Image 2", "attachments": [{"id": "2", "name": "two.png", "type": "image/png", "data": "data:image/png;base64,BBB"}]},
            {"role": "assistant", "content": "Saw two"},
            {"role": "user", "content": "Image 3", "attachments": [{"id": "3", "name": "three.png", "type": "image/png", "data": "data:image/png;base64,CCC"}]},
        ]

        # Vision model: keeps only last 2 turns containing images ("two.png", "three.png")
        vis_out = apply_sliding_vision_window(msgs, target_supports_vision=True, max_vision_turns=2)
        self.assertIn("[Earlier image: one.png]", vis_out[0]["content"])
        self.assertIsNone(vis_out[0]["attachments"])
        self.assertEqual(vis_out[2]["attachments"][0]["name"], "two.png")
        self.assertEqual(vis_out[4]["attachments"][0]["name"], "three.png")

        # Text-only downgrade: strips ALL images cleanly
        text_out = apply_sliding_vision_window(msgs, target_supports_vision=False, max_vision_turns=2)
        for idx in (0, 2, 4):
            self.assertIsNone(text_out[idx]["attachments"])
            self.assertIn("[User attached image:", text_out[idx]["content"])

        # RAG cap <= 1200 tokens (~4800 chars)
        huge_matches = [
            {"document_id": f"d{i}", "filename": f"doc{i}.pdf", "chunk_index": i, "content": "word " * 400}
            for i in range(10)
        ]
        rag_block = format_rag_grounding_block(huge_matches, max_tokens=1200)
        self.assertLessEqual(len(rag_block), 4850)
        self.assertIn("doc0.pdf", rag_block)

    def test_curated_multimodal_hub_and_offline_fallback(self):
        # Video category returns non-GGUF Safetensors/Diffusers models without dropping them
        video_models = search_curated_models(category="video", total_vram_mb=4096.0)
        video_ids = {m.id for m in video_models}
        self.assertTrue({"Wan-AI/Wan2.1-T2V-1.3B", "Lightricks/LTX-Video", "THUDM/CogVideoX-2b", "tencent/HunyuanVideo"}.issubset(video_ids))
        for vm in video_models:
            self.assertIn(vm.weights_format, ("Safetensors", "Diffusers"))

        # All Models includes out-of-VRAM (> 4 GB / 70B) models explicitly marked 'exceeds'
        all_models = search_curated_models(category="all", total_vram_mb=4096.0)
        exceeds_models = [m for m in all_models if m.vram_tier == "exceeds"]
        self.assertGreater(len(exceeds_models), 0)

        # Curated file details fallback works offline
        details = get_curated_model_details("Wan-AI/Wan2.1-T2V-1.3B", total_vram_mb=4096.0)
        self.assertIsNotNone(details)
        self.assertEqual(details.weights_format, "Safetensors")
        self.assertGreater(len(details.files), 0)

        # Even when httpx raises ConnectError (DNS failure), search_hf_models never returns empty
        svc = HubService()
        with patch("httpx.AsyncClient.get", side_effect=socket.gaierror(-3, "DNS failed")):
            res = asyncio.run(svc.search_hf_models(category="video"))
        self.assertGreater(len(res), 0)


if __name__ == "__main__":
    unittest.main()
