#!/usr/bin/env python3
"""
Kultura Host Bridge
Runs on the host machine (outside Docker) so the gateway container can start,
stop and unload desktop inference runtimes that cannot live inside a container:
  - LM Studio local server (managed through its `lms` CLI)
  - Jan desktop local API server (headless launch of the Jan desktop binary)

Uses only the Python standard library and binds to 0.0.0.0 so the gateway
container can reach it through host.docker.internal. Set HOST_BRIDGE_TOKEN to
require an X-Bridge-Token header on every request.
"""

from __future__ import annotations

import json
import logging
import os
import shutil
import signal
import subprocess
import sys
import threading
import time
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Dict, List, Optional, Tuple

LOG_FORMAT = "%(asctime)s [%(levelname)s] %(name)s: %(message)s"
logging.basicConfig(level=logging.INFO, format=LOG_FORMAT)
logger = logging.getLogger("kultura.host_bridge")

HOME = Path.home()
UID = os.getuid()
STATE_DIR = Path(os.getenv("KULTURA_BRIDGE_STATE_DIR", str(HOME / ".local" / "state" / "kultura-host-bridge")))
STATE_DIR.mkdir(parents=True, exist_ok=True)

LMS_BIN = os.getenv("LMSTUDIO_LMS_BIN", str(HOME / ".lmstudio" / "bin" / "lms"))
JAN_BIN = os.getenv("JAN_BIN", "/usr/local/bin/jan")
LMSTUDIO_PORT = int(os.getenv("LMSTUDIO_PORT", "1234"))
JAN_PORT = int(os.getenv("JAN_PORT", "1337"))
BRIDGE_TOKEN = os.getenv("HOST_BRIDGE_TOKEN", "")

_LOCK = threading.Lock()

JAN_PROCESS_NAMES = {"Jan-Desktop", "jan-llama-worker"}


def _http_status(url: str, timeout: float = 1.5) -> int:
    try:
        with urllib.request.urlopen(url, timeout=timeout) as resp:
            return resp.status
    except Exception:
        return 0


def _lmstudio_healthy() -> bool:
    return _http_status(f"http://127.0.0.1:{LMSTUDIO_PORT}/v1/models") == 200


def _jan_healthy() -> bool:
    return _http_status(f"http://127.0.0.1:{JAN_PORT}/v1/models") == 200


def _run(cmd: List[str], timeout: float = 60.0, env: Optional[Dict[str, str]] = None) -> Tuple[int, str]:
    try:
        proc = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            timeout=timeout,
            env=env,
            check=False,
        )
        output = ((proc.stdout or "") + "\n" + (proc.stderr or "")).strip()
        return proc.returncode, output[-2000:]
    except subprocess.TimeoutExpired:
        return 124, f"Command timed out after {timeout}s: {' '.join(cmd)}"
    except Exception as exc:
        return 1, f"Failed to run {' '.join(cmd)}: {exc}"


def _jan_env() -> Dict[str, str]:
    env = os.environ.copy()
    env.setdefault("DISPLAY", ":0")
    env.setdefault("XDG_RUNTIME_DIR", f"/run/user/{UID}")
    env.setdefault("DBUS_SESSION_BUS_ADDRESS", f"unix:path=/run/user/{UID}/bus")
    env.setdefault("WAYLAND_DISPLAY", "wayland-0")
    if not env.get("XAUTHORITY"):
        auth_files = sorted(Path(f"/run/user/{UID}").glob(".mutter-Xwaylandauth.*"))
        if auth_files:
            env["XAUTHORITY"] = str(auth_files[0])
    return env


def _iter_pids_matching(names: set[str]) -> List[int]:
    pids: List[int] = []
    proc_root = Path("/proc")
    self_pid = os.getpid()
    for entry in proc_root.iterdir():
        if not entry.name.isdigit():
            continue
        pid = int(entry.name)
        if pid == self_pid:
            continue
        try:
            raw = (entry / "cmdline").read_bytes()
        except Exception:
            continue
        if not raw:
            continue
        parts = [p.decode("utf-8", errors="ignore") for p in raw.split(b"\x00") if p]
        if not parts:
            continue
        exe = Path(parts[0]).name
        if exe in names:
            pids.append(pid)
            continue
        # Handle wrapped invocations such as `/bin/sh -c ... Jan-Desktop` only when
        # an argv element's basename is an exact process name.
        if any(Path(arg).name in names for arg in parts[1:3]):
            pids.append(pid)
    return pids


def _signal_pids(pids: List[int], sig: int) -> None:
    for pid in pids:
        try:
            # Kill the whole process group for Jan when it owns its own group.
            if os.getpgid(pid) == pid:
                os.killpg(pid, sig)
            else:
                os.kill(pid, sig)
        except Exception:
            try:
                os.kill(pid, sig)
            except Exception:
                pass


def _terminate_jan(timeout: float = 8.0) -> None:
    pids = _iter_pids_matching(JAN_PROCESS_NAMES)
    if not pids:
        return
    logger.info("Stopping Jan processes: %s", pids)
    _signal_pids(pids, signal.SIGTERM)
    deadline = time.time() + timeout
    while time.time() < deadline:
        if not _iter_pids_matching(JAN_PROCESS_NAMES):
            return
        time.sleep(0.25)
    remaining = _iter_pids_matching(JAN_PROCESS_NAMES)
    if remaining:
        logger.info("Force killing Jan processes: %s", remaining)
        _signal_pids(remaining, signal.SIGKILL)
        time.sleep(0.2)


def start_lmstudio() -> Tuple[bool, str]:
    if not os.path.exists(LMS_BIN):
        return False, f"LM Studio CLI not found at {LMS_BIN}"
    with _LOCK:
        if _lmstudio_healthy():
            return True, "LM Studio server already online"
        rc, out = _run([LMS_BIN, "server", "start", "--port", str(LMSTUDIO_PORT), "--bind", "0.0.0.0", "--cors"], timeout=60)
        if _lmstudio_healthy():
            return True, "LM Studio server started"
        return False, f"LM Studio start failed (rc={rc}): {out}"


def stop_lmstudio() -> Tuple[bool, str]:
    if not os.path.exists(LMS_BIN):
        return False, f"LM Studio CLI not found at {LMS_BIN}"
    with _LOCK:
        rc, out = _run([LMS_BIN, "unload", "--all"], timeout=30)
        rc2, out2 = _run([LMS_BIN, "server", "stop"], timeout=30)
        for _ in range(20):
            if not _lmstudio_healthy():
                break
            time.sleep(0.25)
        if _lmstudio_healthy():
            return False, f"LM Studio server still reachable after stop (rc={rc2}): {out2}"
        return True, "LM Studio server stopped"


def unload_lmstudio() -> Tuple[bool, str]:
    if not os.path.exists(LMS_BIN):
        return False, f"LM Studio CLI not found at {LMS_BIN}"
    with _LOCK:
        if not _lmstudio_healthy():
            return True, "LM Studio already offline"
        rc, out = _run([LMS_BIN, "unload", "--all"], timeout=30)
        return rc == 0, out or "LM Studio models unloaded"


def stop_jan() -> Tuple[bool, str]:
    with _LOCK:
        _terminate_jan()
        for _ in range(20):
            if not _jan_healthy():
                break
            time.sleep(0.25)
        if _jan_healthy():
            return False, "Jan local API server still reachable after stop"
        return True, "Jan stopped"


def start_jan() -> Tuple[bool, str]:
    jan_exe = str(Path(JAN_BIN).resolve()) if os.path.exists(JAN_BIN) else ""
    if not jan_exe:
        return False, f"Jan binary not found at {JAN_BIN}"
    with _LOCK:
        if _jan_healthy():
            return True, "Jan local API server already online"
        # Stale/hung Jan processes block a clean Tauri single-instance launch.
        _terminate_jan(timeout=4.0)
        log_path = STATE_DIR / "jan.log"
        log_file = open(log_path, "ab", buffering=0)
        try:
            proc = subprocess.Popen(
                [jan_exe, "--no-sandbox"],
                env=_jan_env(),
                stdin=subprocess.DEVNULL,
                stdout=log_file,
                stderr=subprocess.STDOUT,
                start_new_session=True,
                close_fds=True,
            )
        except Exception as exc:
            return False, f"Failed to launch Jan: {exc}"
        finally:
            log_file.close()
        logger.info("Launched Jan pid=%s (log: %s)", proc.pid, log_path)
        return True, f"Jan launch initiated (pid {proc.pid})"


def unload_jan() -> Tuple[bool, str]:
    return stop_jan()


def health_lmstudio() -> Tuple[bool, str]:
    ok = _lmstudio_healthy()
    return ok, "online" if ok else "offline"


def gpu_processes() -> List[Dict[str, object]]:
    """Return live GPU compute processes as seen on the host (real process names + VRAM)."""
    nvidia_smi = shutil.which("nvidia-smi")
    if not nvidia_smi:
        return []
    rc, out = _run(
        [nvidia_smi, "--query-compute-apps=pid,process_name,used_memory", "--format=csv,noheader,nounits"],
        timeout=5,
    )
    if rc != 0:
        return []
    processes: List[Dict[str, object]] = []
    for line in out.splitlines():
        parts = [part.strip() for part in line.split(",")]
        if len(parts) < 3:
            continue
        try:
            pid = int(parts[0])
            used_mb = float(parts[2])
        except ValueError:
            continue
        processes.append({"pid": pid, "process_name": parts[1], "used_mb": round(used_mb, 1)})
    return processes


def health_jan() -> Tuple[bool, str]:
    ok = _jan_healthy()
    return ok, "online" if ok else "offline"


_ACTIONS = {
    "lmstudio": {
        "start": start_lmstudio,
        "stop": stop_lmstudio,
        "unload": unload_lmstudio,
        "health": health_lmstudio,
    },
    "jan": {
        "start": start_jan,
        "stop": stop_jan,
        "unload": unload_jan,
        "health": health_jan,
    },
}


class BridgeHandler(BaseHTTPRequestHandler):
    server_version = "KulturaHostBridge/1.0"

    def log_message(self, fmt: str, *args) -> None:
        logger.info("%s - %s", self.address_string(), fmt % args)

    def _send(self, code: int, payload: dict) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _authorized(self) -> bool:
        if not BRIDGE_TOKEN:
            return True
        return self.headers.get("X-Bridge-Token", "") == BRIDGE_TOKEN

    def _dispatch(self, method: str.upper()) -> None:
        if not self._authorized():
            self._send(401, {"ok": False, "detail": "Invalid bridge token"})
            return
        path = self.path.split("?", 1)[0].strip("/")
        parts = path.split("/")
        if method == "GET" and parts == ["health"]:
            self._send(200, {"ok": True, "providers": {"lmstudio": _lmstudio_healthy(), "jan": _jan_healthy()}})
            return
        if method == "GET" and parts == ["gpu", "processes"]:
            self._send(200, {"ok": True, "processes": gpu_processes()})
            return
        if len(parts) == 3 and parts[0] == "providers":
            pid, action = parts[1], parts[2]
            spec = _ACTIONS.get(pid)
            if not spec or action not in spec:
                self._send(404, {"ok": False, "detail": f"Unknown bridge target: {pid}/{action}"})
                return
            if action == "health" and method != "GET":
                self._send(405, {"ok": False, "detail": "Use GET for health"})
                return
            if action != "health" and method != "POST":
                self._send(405, {"ok": False, "detail": "Use POST for lifecycle actions"})
                return
            ok, message = spec[action]()
            self._send(200 if ok else 500, {"ok": ok, "provider": pid, "action": action, "detail": message})
            return
        self._send(404, {"ok": False, "detail": "Not found"})

    def do_GET(self) -> None:
        self._dispatch("GET")

    def do_POST(self) -> None:
        # Drain any request body so keep-alive connections stay healthy.
        try:
            length = int(self.headers.get("Content-Length", "0") or "0")
            if length > 0:
                self.rfile.read(min(length, 1024 * 1024))
        except Exception:
            pass
        self._dispatch("POST")


def main() -> None:
    host = os.getenv("HOST_BRIDGE_HOST", "0.0.0.0")
    port = int(os.getenv("HOST_BRIDGE_PORT", "8765"))
    server = ThreadingHTTPServer((host, port), BridgeHandler)
    logger.info("Kultura host bridge listening on http://%s:%s", host, port)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
