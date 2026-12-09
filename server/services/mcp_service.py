"""
MCP (Model Context Protocol) Tool Gateway Service
Connects to Kultura MCP sidecar with KULTURA_OFFLINE enforcement,
defense-in-depth pre-validation, per-user rate limiting, and structured audit logging.
"""

import logging
import time
from typing import Any, Optional
import httpx

from config import settings
from services.mcp_guard import McpRateLimiter, prevalidate_mcp_call, sanitize_args_for_audit

logger = logging.getLogger("kultura.mcp")
OUTBOUND_TOOL_KEYWORDS = ("fetch", "http", "web", "search", "crawl", "scrape", "github", "brave", "tavily")


async def _resolve_mcp_endpoint() -> Optional[str]:
    async with httpx.AsyncClient(timeout=2.0) as client:
        for base in (settings.MCP_BASE_URL, settings.LOCAL_MCP_URL):
            try:
                res = await client.get(f"{base.rstrip('/')}/health")
                if res.status_code < 500:
                    return base.rstrip("/")
            except Exception:
                continue
    return None


class McpService:
    def __init__(self) -> None:
        self._rate_limiter = McpRateLimiter()

    async def get_status(self) -> dict:
        endpoint = await _resolve_mcp_endpoint()
        return {"provider": "mcp-gateway", "available": endpoint is not None, "endpoint": endpoint, "offline_mode": settings.KULTURA_OFFLINE}

    async def list_tools(self) -> list[dict]:
        endpoint = await _resolve_mcp_endpoint()
        if not endpoint:
            return []
        async with httpx.AsyncClient(timeout=5.0) as client:
            for path in ("/tools", "/api/tools", "/mcp/tools"):
                try:
                    res = await client.get(f"{endpoint}{path}")
                    if res.status_code == 200:
                        data = res.json()
                        tools = data if isinstance(data, list) else data.get("tools", [])
                        if settings.KULTURA_OFFLINE:
                            tools = [t for t in tools if not any(kw in str(t.get("name", "")).lower() for kw in OUTBOUND_TOOL_KEYWORDS)]
                        return tools
                except Exception:
                    continue
        return []

    async def execute_tool(self, tool_name: str, arguments: dict[str, Any], user_id: str = "system") -> dict:
        t0 = time.perf_counter()
        audit_args = sanitize_args_for_audit(arguments)
        status_label = "ok"
        try:
            self._rate_limiter.check_and_record(user_id)
            if settings.KULTURA_OFFLINE and any(kw in tool_name.lower() for kw in OUTBOUND_TOOL_KEYWORDS):
                raise PermissionError(f"Tool '{tool_name}' is blocked because KULTURA_OFFLINE=true (air-gapped mode).")

            prevalidate_mcp_call(tool_name, arguments)

            endpoint = await _resolve_mcp_endpoint()
            if not endpoint:
                raise RuntimeError("MCP Gateway is not running. Start it with: docker compose --profile mcp up -d")

            async with httpx.AsyncClient(timeout=60.0) as client:
                res = await client.post(
                    f"{endpoint}/mcp",
                    json={"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": tool_name, "arguments": arguments}},
                )
                if res.status_code == 403:
                    raise PermissionError(res.json().get("detail", "Forbidden"))
                if res.status_code == 400:
                    raise ValueError(res.json().get("detail", "Invalid tool arguments"))
                res.raise_for_status()
                return res.json()
        except Exception as exc:
            status_label = f"error:{type(exc).__name__}"
            raise
        finally:
            dur_ms = round((time.perf_counter() - t0) * 1000.0, 2)
            logger.info(f"MCP_AUDIT user_id={user_id} tool={tool_name} args={audit_args} duration_ms={dur_ms} status={status_label}")


mcp_service = McpService()
