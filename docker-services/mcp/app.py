"""
Kultura MCP Gateway (First-Party)
Provides hardened OpenAI/MCP-compatible JSON-RPC 2.0 tool discovery & execution.
"""

from datetime import datetime, timezone
import os
from pathlib import Path
from typing import Any
from urllib.parse import urljoin

from bs4 import BeautifulSoup
from fastapi import FastAPI, HTTPException
import httpx
from pydantic import BaseModel

from security import (
    read_safe_text_prefix,
    resolve_safe_workspace_path,
    safe_eval_math,
    validate_public_url_ssrf,
)

app = FastAPI(title="Kultura MCP Gateway", version="0.3.0")

WORKSPACE_DIR = Path(os.getenv("MCP_WORKSPACE_DIR", "/workspace")).resolve()
MAX_FETCH_BYTES = 262144  # 256 KB strict cap

TOOLS = [
    {
        "name": "get_current_time",
        "description": "Return the current UTC date and time in ISO-8601 format.",
        "inputSchema": {"type": "object", "properties": {}, "required": []},
    },
    {
        "name": "calculate",
        "description": "Safely evaluate a bounded arithmetic expression using AST parsing.",
        "inputSchema": {"type": "object", "properties": {"expression": {"type": "string"}}, "required": ["expression"]},
    },
    {
        "name": "list_workspace_files",
        "description": "List non-hidden files inside the mounted read-only /workspace directory.",
        "inputSchema": {"type": "object", "properties": {"subdir": {"type": "string", "default": ""}}, "required": []},
    },
    {
        "name": "read_workspace_file",
        "description": "Read a UTF-8 text file from /workspace (max 32 KB, blocks dotfiles/secrets).",
        "inputSchema": {"type": "object", "properties": {"path": {"type": "string"}}, "required": ["path"]},
    },
    {
        "name": "web_fetch",
        "description": "Fetch clean readable text from a validated public HTTP/HTTPS URL (SSRF-protected).",
        "inputSchema": {"type": "object", "properties": {"url": {"type": "string"}}, "required": ["url"]},
    },
]


class RpcRequest(BaseModel):
    jsonrpc: str = "2.0"
    id: int | str | None = 1
    method: str
    params: dict[str, Any] = {}


@app.get("/health")
def health():
    return {"status": "ok", "service": "kultura-mcp", "tools_count": len(TOOLS)}


@app.get("/tools")
def list_tools():
    return {"tools": TOOLS}


async def _fetch_public_url(url: str) -> dict[str, Any]:
    current = validate_public_url_ssrf(url)
    async with httpx.AsyncClient(timeout=10.0, follow_redirects=False) as client:
        for _ in range(4):
            async with client.stream("GET", current, headers={"User-Agent": "KulturaMCP/0.3"}) as res:
                if res.status_code in (301, 302, 303, 307, 308) and res.headers.get("location"):
                    nxt = urljoin(current, res.headers["location"])
                    current = validate_public_url_ssrf(nxt)
                    continue
                res.raise_for_status()
                chunks: list[bytes] = []
                total = 0
                async for piece in res.aiter_bytes():
                    chunks.append(piece)
                    total += len(piece)
                    if total >= MAX_FETCH_BYTES:
                        break
                html_text = b"".join(chunks)[:MAX_FETCH_BYTES].decode("utf-8", errors="replace")
                soup = BeautifulSoup(html_text, "html.parser")
                for tag in soup(["script", "style", "noscript"]):
                    tag.decompose()
                clean_text = " ".join(soup.get_text(separator=" ").split())[:16000]
                return {"url": current, "status": res.status_code, "bytes_read": min(total, MAX_FETCH_BYTES), "text": clean_text}
    raise ValueError("Too many redirects")


async def _run_tool(name: str, arguments: dict[str, Any]) -> dict[str, Any]:
    if name == "get_current_time":
        return {"utc": datetime.now(timezone.utc).isoformat()}

    if name == "calculate":
        expr = str(arguments.get("expression", "")).strip()
        if not expr:
            raise ValueError("Missing 'expression'")
        return {"expression": expr, "result": safe_eval_math(expr)}

    if name == "list_workspace_files":
        subdir = str(arguments.get("subdir", ""))
        target = resolve_safe_workspace_path(WORKSPACE_DIR, subdir, allow_empty=True)
        if not target.exists():
            return {"files": [], "note": "Workspace directory not mounted or empty"}
        items = [
            p.name + ("/" if p.is_dir() else "")
            for p in sorted(target.iterdir())[:200]
            if not p.name.startswith(".")
        ]
        return {"directory": str(subdir or "."), "files": items}

    if name == "read_workspace_file":
        rel = str(arguments.get("path", ""))
        target = resolve_safe_workspace_path(WORKSPACE_DIR, rel, allow_empty=False)
        return {"path": rel, "content": read_safe_text_prefix(target)}

    if name == "web_fetch":
        return await _fetch_public_url(str(arguments.get("url", "")))

    raise KeyError(f"Unknown tool: {name}")


@app.post("/mcp")
async def mcp_rpc(req: RpcRequest):
    if req.method == "tools/list":
        return {"jsonrpc": "2.0", "id": req.id, "result": {"tools": TOOLS}}
    if req.method == "tools/call":
        name = req.params.get("name", "")
        arguments = req.params.get("arguments", {}) or {}
        try:
            output = await _run_tool(name, arguments)
            return {"jsonrpc": "2.0", "id": req.id, "result": {"content": output}}
        except KeyError as e:
            raise HTTPException(status_code=404, detail=str(e))
        except PermissionError as e:
            raise HTTPException(status_code=403, detail=str(e))
        except Exception as e:
            raise HTTPException(status_code=400, detail=str(e))
    raise HTTPException(status_code=400, detail=f"Unsupported RPC method: {req.method}")
