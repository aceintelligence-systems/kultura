"""
Kultura GPU Engine Launcher
llama.cpp and KoboldCpp are single-model containers: swapping models means
recreating the container with a new command line, which `docker_manager`'s
generic start/stop lifecycle doesn't cover. This module builds and runs that
one-off `containers.run(...)` call, with identity/port pulled from the
provider registry — never a hardcoded container name here.
"""

import asyncio
import logging
import os
from typing import Dict, Optional, Tuple

from core.registry import get_provider
from services.docker_manager import docker_manager

logger = logging.getLogger("kultura.docker.launcher")

_GPU_DEVICE_NODES = ("/dev/nvidia0", "/dev/nvidiactl", "/dev/nvidia-uvm")
_CUDA_LIBS = (
    "/usr/lib/x86_64-linux-gnu/libcuda.so.1",
    "/usr/lib/x86_64-linux-gnu/libnvidia-ml.so.1",
    "/usr/lib/x86_64-linux-gnu/libnvidia-ptxjitcompiler.so.1",
    "/usr/lib/x86_64-linux-gnu/libnvidia-nvvm.so.4",
)


def get_host_models_dir() -> str:
    host_dir = os.getenv("HOST_MODELS_DIR")
    if host_dir:
        return host_dir
    client = docker_manager.client
    if client:
        for cid in ("kultura-gateway", "kultura", os.getenv("HOSTNAME", "")):
            if not cid:
                continue
            try:
                c = client.containers.get(cid)
                for m in c.attrs.get("Mounts", []):
                    if m.get("Destination") == "/models":
                        return m.get("Source", "/models")
            except Exception:
                pass
    from core.config import settings
    return settings.MODELS_DIR


def get_network() -> Optional[str]:
    client = docker_manager.client
    if not client:
        return "bridge"
    for cid in ("kultura-gateway", "kultura", os.getenv("HOSTNAME", "")):
        if not cid:
            continue
        try:
            c = client.containers.get(cid)
            nets = list((c.attrs.get("NetworkSettings", {}).get("Networks") or {}).keys())
            preferred = next((n for n in nets if "kultura-net" in n), None)
            if preferred:
                return preferred
            non_default = next((n for n in nets if n not in ("bridge", "host", "none")), None)
            if non_default:
                return non_default
        except Exception:
            pass
    if docker_manager.compose_project:
        try:
            net_name = f"{docker_manager.compose_project}_kultura-net"
            client.networks.get(net_name)
            return net_name
        except Exception:
            pass
    return "bridge"


async def _recreate_single_model_container(
    provider_id: str, model_file: str, mmproj_file: Optional[str], fallback_image: Optional[str] = None,
) -> Tuple[bool, Optional[str]]:
    client = docker_manager.client
    if not client:
        return False, "Docker daemon not reachable"

    spec = get_provider(provider_id)
    container_name = spec.container_name
    is_kobold = provider_id == "koboldcpp"
    if is_kobold:
        image_name = "ghcr.io/lostruins/koboldcpp:latest"
        if not docker_manager.has_image(image_name):
            if fallback_image and docker_manager.has_image(fallback_image):
                image_name = fallback_image
            else:
                return False, f"Engine image {image_name} not found locally."
    else:
        image_name = "ghcr.io/ggml-org/llama.cpp:server-cuda"
        if not docker_manager.has_image(image_name):
            if docker_manager.has_image("kultura-ollama:local"):
                image_name = "kultura-ollama:local"
            elif fallback_image and docker_manager.has_image(fallback_image):
                image_name = fallback_image
            else:
                return False, f"Engine image {image_name} not found locally."

    cmd_args = [
        "-m", f"/models/{model_file}", "--host", "0.0.0.0", "--port", str(spec.default_port),
        "-ngl", "99", "-c", "2048", "--jinja",
    ]
    if mmproj_file:
        cmd_args.extend(["--mmproj", f"/models/{mmproj_file}"])

    try:
        loop = asyncio.get_running_loop()
        try:
            existing = await loop.run_in_executor(None, client.containers.get, container_name)
            logger.info(f"Recreating {container_name} with model: {model_file}")
            await loop.run_in_executor(None, lambda: existing.remove(force=True))
        except Exception:
            pass

        host_models_dir = get_host_models_dir()
        mounts: Dict[str, Dict[str, str]] = {host_models_dir: {"bind": "/models", "mode": "ro"}}
        for lib in _CUDA_LIBS:
            if os.path.exists(lib):
                mounts[lib] = {"bind": lib, "mode": "ro"}
        if is_kobold and os.path.exists("/usr/bin/nvidia-smi"):
            mounts["/usr/bin/nvidia-smi"] = {"bind": "/usr/bin/nvidia-smi", "mode": "ro"}
        devices = [f"{d}:{d}:rwm" for d in _GPU_DEVICE_NODES if os.path.exists(d)]
        net = get_network()

        if is_kobold:
            # KoboldCpp's official image runs /opt/koboldcpp/docker-helper.sh, which reads
            # KCPP_* env vars and keeps the downloaded binary/model metadata in /workspace.
            default_workspace = "/tmp/kultura-koboldcpp-workspace"
            models_parent = os.path.dirname(host_models_dir)
            if models_parent and models_parent not in ("/", "\\"):
                default_workspace = os.path.join(models_parent, ".koboldcpp-workspace")
            workspace_dir = os.getenv("KOBOLDCPP_WORKSPACE_DIR") or default_workspace
            mounts[workspace_dir] = {"bind": "/workspace", "mode": "rw"}
            env = {
                "KCPP_MODEL": f"/models/{model_file}",
                "KCPP_ARGS": f"--port {spec.default_port} --usecuda --gpulayers 99 --contextsize 4096",
                "KCPP_DONT_TUNNEL": "true",
                "KCPP_DONT_UPDATE": "true",
            }
            if mmproj_file:
                env["KCPP_MMPROJ"] = f"/models/{mmproj_file}"
            entrypoint_bin = None
            run_command = None
        else:
            env = {}
            entrypoint_bin = "/app/llama-server" if "llama.cpp" in image_name else "/usr/local/lib/ollama/llama-server"
            run_command = cmd_args

        def _run():
            run_kwargs = dict(
                image=image_name, name=container_name,
                volumes=mounts, ports={f"{spec.default_port}/tcp": spec.default_port},
                detach=True,
            )
            if env:
                run_kwargs["environment"] = env
            if entrypoint_bin:
                run_kwargs["entrypoint"] = entrypoint_bin
            if run_command is not None:
                run_kwargs["command"] = run_command
            if devices:
                run_kwargs["devices"] = devices
            if net:
                run_kwargs["network"] = net
            return client.containers.run(**run_kwargs)

        await loop.run_in_executor(None, _run)
        logger.info(f"Successfully launched {container_name} with {model_file}")
        return True, None
    except Exception as e:
        logger.warning(f"Error launching {container_name}: {e}")
        return False, str(e)
    finally:
        docker_manager.invalidate_discovery()


async def restart_llamacpp_with_model(model_file: str, mmproj_file: Optional[str] = None) -> Tuple[bool, Optional[str]]:
    return await _recreate_single_model_container("llamacpp", model_file, mmproj_file)


async def restart_koboldcpp_with_model(model_file: str, mmproj_file: Optional[str] = None) -> bool:
    ok, _ = await _recreate_single_model_container(
        "koboldcpp", model_file, mmproj_file, fallback_image="ghcr.io/lostruins/koboldcpp:latest",
    )
    return ok
