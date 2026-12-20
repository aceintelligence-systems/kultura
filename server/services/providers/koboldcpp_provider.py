import asyncio
import logging
from pathlib import Path
from typing import List, Optional, AsyncGenerator, Dict, Any
import httpx

from config import settings
from schemas.provider_schemas import ModelInfo
from services.docker_manager import docker_manager
from services.providers.base import BaseProvider

logger = logging.getLogger("kultura.provider.koboldcpp")


class KoboldCppProvider(BaseProvider):
    @property
    def name(self) -> str:
        return "koboldcpp"

    def get_base_url(self) -> str:
        return settings.KOBOLDCPP_BASE_URL

    async def _resolve_url(self) -> str:
        candidates = ["http://kultura-koboldcpp:5001", settings.KOBOLDCPP_BASE_URL, settings.LOCAL_KOBOLDCPP_URL]
        for url in dict.fromkeys(candidates):
            try:
                async with httpx.AsyncClient(timeout=1.0) as client:
                    resp = await client.get(f"{url}/api/v1/model")
                    if resp.status_code == 200:
                        return url
            except Exception:
                pass
        return settings.KOBOLDCPP_BASE_URL

    async def check_health(self) -> bool:
        candidates = ["http://kultura-koboldcpp:5001", settings.KOBOLDCPP_BASE_URL, settings.LOCAL_KOBOLDCPP_URL]
        for url in dict.fromkeys(candidates):
            try:
                async with httpx.AsyncClient(timeout=1.0) as client:
                    resp = await client.get(f"{url}/api/v1/model")
                    if resp.status_code == 200:
                        return True
            except Exception:
                pass
        return False

    async def list_models(self) -> List[ModelInfo]:
        """Scans /models for .gguf files and enriches GGUF & live engine context limits."""
        from services.context_meta import read_gguf_context_meta

        models: List[ModelInfo] = []
        models_dir = Path(settings.MODELS_DIR) if Path(settings.MODELS_DIR).exists() else Path("./models").resolve()

        if models_dir.exists():
            for f in models_dir.glob("*.gguf"):
                if ".part" in f.name.lower() or f.name.endswith(".tmp") or f.name.startswith("."):
                    continue
                if "mmproj" in f.name.lower():
                    continue
                gguf_meta = read_gguf_context_meta(f)
                base_stem = f.stem.split(".")[0].lower()
                has_mmproj = models_dir.exists() and any(
                    "mmproj" in p.name.lower() and base_stem in p.name.lower()
                    for p in models_dir.glob("*.gguf")
                )
                models.append(
                    ModelInfo(
                        id=f.name,
                        name=f.name,
                        provider=self.name,
                        size_bytes=f.stat().st_size,
                        format="gguf",
                        is_active=False,
                        supports_vision=has_mmproj,
                        context_length=gguf_meta.get("context_length"),
                        architecture=gguf_meta.get("architecture"),
                        parameter_size=gguf_meta.get("parameter_size"),
                    )
                )

        status = docker_manager.get_container_status(self.container_name)
        if status.get("running"):
            try:
                base_url = await self._resolve_url()
                async with httpx.AsyncClient(timeout=1.5) as client:
                    active_ctx = None
                    try:
                        ctx_resp = await client.get(f"{base_url}/api/extra/true_max_context_length")
                        if ctx_resp.status_code == 200:
                            active_ctx = ctx_resp.json().get("value")
                    except Exception:
                        pass
                    if active_ctx is None:
                        try:
                            p_resp = await client.get(f"{base_url}/props")
                            if p_resp.status_code == 200:
                                active_ctx = p_resp.json().get("default_generation_settings", {}).get("n_ctx")
                        except Exception:
                            pass

                    resp = await client.get(f"{base_url}/api/v1/model")
                    if resp.status_code == 200:
                        current_model = str(resp.json().get("result", "") or "").lower()
                        for m in models:
                            stem = Path(m.name).stem.lower()
                            if current_model and (
                                m.name.lower() in current_model or stem in current_model
                            ):
                                m.is_active = True
                                if isinstance(active_ctx, int) and active_ctx > 0:
                                    m.active_context_length = active_ctx
            except Exception:
                pass

        return models

    async def unload(self, model: Optional[str] = None) -> bool:
        logger.info("Stopping koboldcpp container to free VRAM...")
        return await docker_manager.stop_container(self.container_name)

    async def load(self, model: str, mmproj: Optional[str] = None) -> AsyncGenerator[Dict[str, str], None]:
        models_dir = Path(settings.MODELS_DIR)
        model_path = models_dir / model
        if not model_path.exists():
            yield {"step": "error", "message": f"Model '{model}' not found in {settings.MODELS_DIR}. Place .gguf in ./models."}
            return

        from services.docker_engine_launcher import restart_koboldcpp_with_model

        yield {"step": "starting_container", "message": f"Starting KoboldCpp container with {model}..."}
        success = await restart_koboldcpp_with_model(model, mmproj)
        if not success:
            yield {"step": "error", "message": f"Failed to start {self.container_name}"}
            return

        yield {"step": "loading_weights_to_vram", "message": "Allocating CuBLAS layers in VRAM..."}
        ready = False
        for attempt in range(120):
            await asyncio.sleep(1.0)
            if attempt >= 3:
                cstatus = docker_manager.get_container_status(self.container_name)
                if cstatus.get("exists") and not cstatus.get("running"):
                    yield {
                        "step": "error",
                        "message": f"KoboldCpp container exited while loading {model} (possible VRAM OOM or incompatible GGUF).",
                    }
                    return
            if await self.check_health():
                ready = True
                break

        if ready:
            yield {"step": "ready", "message": f"KoboldCpp loaded {model} successfully"}
        else:
            yield {"step": "error", "message": f"KoboldCpp did not finish loading {model} within 120s."}

    async def chat_completion_stream(self, payload: Dict[str, Any]) -> AsyncGenerator[str, None]:
        base_url = await self._resolve_url()
        url = f"{base_url}/v1/chat/completions"
        stream_timeout = httpx.Timeout(connect=10.0, read=60.0, write=10.0, pool=10.0)
        async with httpx.AsyncClient(timeout=stream_timeout) as client:
            async with client.stream("POST", url, json=payload) as response:
                if response.status_code != 200:
                    err_body = await response.aread()
                    yield f"data: {{\"error\": \"KoboldCpp error: {err_body.decode('utf-8', errors='ignore')}\"}}\n\n"
                    return
                async for line in response.aiter_lines():
                    if line:
                        yield f"{line}\n"
