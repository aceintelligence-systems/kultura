"""
Gateway-side Defense-in-Depth Validators & Rate Limiter for MCP Execution
Provides SSRF IP validation, path-traversal prevention, safe AST bounds checks,
and sliding-window per-user rate limiting cleanly independent of the MCP sidecar.
"""

import ast
import collections
import ipaddress
import re
import socket
import time
from typing import Any, Dict
from urllib.parse import urlparse

RATE_LIMIT_MAX_CALLS = 30
RATE_LIMIT_WINDOW_SEC = 60.0
INTERNAL_HOSTS = {
    "localhost", "ollama", "llamacpp", "koboldcpp", "db", "postgres", "whisper",
    "kokoro", "embeddings", "docling", "mcp", "gateway", "frontend",
    "docker-socket-proxy", "host.docker.internal", "metadata.google.internal",
}


class RateLimitExceeded(Exception):
    pass


class McpRateLimiter:
    def __init__(self, max_calls: int = RATE_LIMIT_MAX_CALLS, window_sec: float = RATE_LIMIT_WINDOW_SEC):
        self._max_calls = max_calls
        self._window_sec = window_sec
        self._buckets: Dict[str, collections.deque[float]] = {}

    def check_and_record(self, user_id: str) -> None:
        now = time.monotonic()
        q = self._buckets.setdefault(user_id, collections.deque())
        while q and (now - q[0]) > self._window_sec:
            q.popleft()
        if len(q) >= self._max_calls:
            raise RateLimitExceeded(f"MCP rate limit exceeded ({self._max_calls} calls / {int(self._window_sec)}s).")
        q.append(now)


def sanitize_args_for_audit(arguments: Dict[str, Any]) -> Dict[str, Any]:
    out: Dict[str, Any] = {}
    for k, v in (arguments or {}).items():
        if any(s in str(k).lower() for s in ("key", "token", "secret", "password")):
            out[k] = "[REDACTED]"
        else:
            s = str(v)
            out[k] = s[:120] + ("..." if len(s) > 120 else "")
    return out


def prevalidate_mcp_call(tool_name: str, arguments: Dict[str, Any]) -> None:
    """Defense-in-depth argument check on gateway before proxying to MCP sidecar."""
    if tool_name == "calculate":
        expr = str(arguments.get("expression", "")).strip()
        if not expr or len(expr) > 512:
            raise ValueError("Invalid math expression length")
        tree = ast.parse(expr, mode="eval").body
        for node in ast.walk(tree):
            if isinstance(node, ast.Constant) and isinstance(node.value, bool):
                raise ValueError("Boolean constants forbidden in arithmetic")
            if isinstance(node, ast.BinOp) and isinstance(node.op, ast.Pow):
                if isinstance(node.right, ast.Constant) and isinstance(node.right.value, (int, float)) and abs(node.right.value) > 1000:
                    raise PermissionError("Exponent exceeds security cap (1000)")
    elif tool_name in ("list_workspace_files", "read_workspace_file"):
        key = "subdir" if tool_name == "list_workspace_files" else "path"
        raw = str(arguments.get(key, "")).strip()
        if raw.startswith("/") or ".." in PathParts(raw):
            raise PermissionError("Path traversal outside workspace is forbidden")
        for seg in PathParts(raw):
            low = seg.lower()
            if low.startswith(".") or low.endswith((".pem", ".key", ".p12")) or low in ("id_rsa", "id_ed25519"):
                raise PermissionError(f"Access to hidden/sensitive path '{seg}' is forbidden")
    elif tool_name == "web_fetch":
        url = str(arguments.get("url", "")).strip()
        parsed = urlparse(url)
        if parsed.scheme not in ("http", "https") or not parsed.hostname:
            raise ValueError("URL must be valid http:// or https://")
        if parsed.username or parsed.password:
            raise ValueError("Embedded URL credentials are forbidden")
        host = parsed.hostname.lower().rstrip(".")
        if host in INTERNAL_HOSTS or host.endswith((".local", ".internal")):
            raise PermissionError(f"SSRF blocked: internal host '{host}' is forbidden")
        try:
            for entry in socket.getaddrinfo(host, parsed.port or (443 if parsed.scheme == "https" else 80), type=socket.SOCK_STREAM):
                ip = ipaddress.ip_address(entry[4][0].split("%")[0])
                if not ip.is_global or ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved:
                    raise PermissionError(f"SSRF blocked: private/reserved IP '{ip}'")
        except PermissionError:
            raise
        except OSError:
            pass


def PathParts(p: str) -> list[str]:
    return [seg for seg in re.split(r"[/\\]+", p) if seg]
