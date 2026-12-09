"""
Hardened Security Validators for Kultura MCP Sandbox:
- Strict AST arithmetic parser (blocks bools, extreme exponents > 1000, deep AST trees)
- Symlink-safe Path.is_relative_to containment + sensitive dotfile/secret rejection
- Streaming 32 KB text prefix reader rejecting NUL/binary payloads
- Strict SSRF validator resolving DNS IPs before HTTP connect & across redirects
"""

import ast
import ipaddress
import operator
from pathlib import Path
import socket
from urllib.parse import urlparse

MAX_READ_BYTES = 32768
MAX_POW_EXP = 1000
MAX_POW_BASE = 1e9
MAX_AST_DEPTH = 32
FORBIDDEN_SUFFIXES = (".pem", ".key", ".p12", ".pfx", ".crt")
FORBIDDEN_NAMES = {"id_rsa", "id_ed25519", "id_ecdsa", "authorized_keys", "known_hosts"}
INTERNAL_HOSTNAMES = {
    "localhost", "ollama", "llamacpp", "koboldcpp", "db", "postgres", "whisper",
    "kokoro", "embeddings", "docling", "mcp", "gateway", "frontend",
    "docker-socket-proxy", "host.docker.internal", "metadata.google.internal",
}

_ALLOWED_OPS = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: operator.truediv,
    ast.FloorDiv: operator.floordiv,
    ast.Mod: operator.mod,
    ast.Pow: operator.pow,
    ast.USub: operator.neg,
    ast.UAdd: operator.pos,
}


def safe_eval_math(expr: str) -> float:
    """Safely evaluate bounded numeric arithmetic using Python's ast module."""
    if len(expr) > 512:
        raise ValueError("Expression too long (max 512 chars)")
    node = ast.parse(expr, mode="eval").body

    def _eval(n: ast.AST, depth: int = 0) -> float:
        if depth > MAX_AST_DEPTH:
            raise ValueError("Expression nesting exceeds maximum depth (32)")
        if isinstance(n, ast.Constant):
            if isinstance(n.value, bool) or not isinstance(n.value, (int, float)):
                raise ValueError("Only int and float literals are allowed")
            return float(n.value)
        if isinstance(n, ast.UnaryOp) and type(n.op) in _ALLOWED_OPS:
            return _ALLOWED_OPS[type(n.op)](_eval(n.operand, depth + 1))
        if isinstance(n, ast.BinOp) and type(n.op) in _ALLOWED_OPS:
            left = _eval(n.left, depth + 1)
            right = _eval(n.right, depth + 1)
            if isinstance(n.op, ast.Pow):
                if abs(right) > MAX_POW_EXP or abs(left) > MAX_POW_BASE:
                    raise ValueError(f"Exponentiation out of safe bounds (|exp| <= {MAX_POW_EXP})")
            return _ALLOWED_OPS[type(n.op)](left, right)
        raise ValueError("Unsupported AST expression node")

    return _eval(node)


def resolve_safe_workspace_path(workspace_dir: Path, raw_rel: str, allow_empty: bool = False) -> Path:
    root = workspace_dir.resolve()
    rel = (raw_rel or "").strip()
    if rel.startswith("/") or rel.startswith("\\"):
        raise PermissionError("Absolute paths are forbidden outside workspace")
    if not rel and not allow_empty:
        raise ValueError("Missing file path")

    target = (root / rel).resolve() if rel else root
    if not target.is_relative_to(root):
        raise PermissionError("Path traversal outside workspace is forbidden")

    if target != root:
        rel_parts = target.relative_to(root).parts
        for part in rel_parts:
            low = part.lower()
            if low.startswith(".") or low in FORBIDDEN_NAMES or low.endswith(FORBIDDEN_SUFFIXES):
                raise PermissionError(f"Access to sensitive or hidden path '{part}' is forbidden")

    return target


def read_safe_text_prefix(target: Path) -> str:
    if not target.is_file():
        raise FileNotFoundError(f"File not found: {target.name}")
    with target.open("rb") as f:
        raw = f.read(MAX_READ_BYTES)
    if b"\x00" in raw:
        raise ValueError("Binary files cannot be read by read_workspace_file")
    try:
        return raw.decode("utf-8", errors="strict")
    except UnicodeDecodeError as exc:
        raise ValueError("File is not valid UTF-8 text") from exc


def validate_public_url_ssrf(url: str) -> str:
    """Ensure URL targets an external globally-routable HTTP(S) host, blocking internal/private IPs."""
    parsed = urlparse((url or "").strip())
    if parsed.scheme not in ("http", "https"):
        raise ValueError("URL must start with http:// or https://")
    if parsed.username or parsed.password:
        raise ValueError("Embedded URL credentials are forbidden")
    host = (parsed.hostname or "").strip().lower().rstrip(".")
    if not host:
        raise ValueError("URL is missing a valid hostname")
    if host in INTERNAL_HOSTNAMES or host.endswith(".local") or host.endswith(".internal"):
        raise PermissionError(f"SSRF blocked: internal hostname '{host}' is forbidden")

    port = parsed.port or (443 if parsed.scheme == "https" else 80)
    try:
        addr_info = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    except OSError as exc:
        raise ValueError(f"DNS resolution failed for '{host}': {exc}") from exc

    if not addr_info:
        raise ValueError(f"No IP addresses resolved for '{host}'")

    for entry in addr_info:
        ip_str = entry[4][0].split("%")[0]
        ip_obj = ipaddress.ip_address(ip_str)
        if (
            not ip_obj.is_global
            or ip_obj.is_private
            or ip_obj.is_loopback
            or ip_obj.is_link_local
            or ip_obj.is_reserved
            or ip_obj.is_multicast
            or ip_obj.is_unspecified
        ):
            raise PermissionError(f"SSRF blocked: resolved IP '{ip_str}' is non-public/reserved")

    return parsed.geturl()
