"""
Kultura MCP Tool-Calling Loop Bridge
Converts MCP tool definitions into OpenAI function-calling tool schemas and
executes model-requested tool calls safely through mcp_service (with RBAC,
SSRF/path guards, KULTURA_OFFLINE enforcement, and per-user rate limits).
"""

import json
import logging
from typing import Any, Dict, List, Tuple

from services.mcp_service import mcp_service

logger = logging.getLogger("kultura.services.tool_loop")
MAX_TOOL_ROUNDS = 4


def mcp_tools_to_openai_tools(mcp_tools: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Convert MCP tool definitions to OpenAI Chat Completions `tools` format."""
    openai_tools: List[Dict[str, Any]] = []
    for t in mcp_tools or []:
        name = str(t.get("name") or "").strip()
        if not name:
            continue
        params = t.get("inputSchema") or {"type": "object", "properties": {}}
        openai_tools.append({
            "type": "function",
            "function": {
                "name": name,
                "description": str(t.get("description") or ""),
                "parameters": params,
            },
        })
    return openai_tools


def parse_tool_arguments(raw_args: Any) -> Dict[str, Any]:
    if isinstance(raw_args, dict):
        return raw_args
    if isinstance(raw_args, str) and raw_args.strip():
        try:
            parsed = json.loads(raw_args)
            if isinstance(parsed, dict):
                return parsed
        except Exception:
            pass
    return {}


async def execute_tool_calls_safely(
    tool_calls: List[Dict[str, Any]],
    user_id: str,
) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
    """
    Execute accumulated OpenAI-format tool calls via mcp_service.
    Returns (event_records, openai_tool_messages).
    """
    records: List[Dict[str, Any]] = []
    tool_messages: List[Dict[str, Any]] = []

    for tc in tool_calls:
        tc_id = str(tc.get("id") or f"call_{len(records)}")
        fn = tc.get("function") or {}
        name = str(fn.get("name") or "").strip()
        raw_args = fn.get("arguments")
        args = parse_tool_arguments(raw_args)

        try:
            res = await mcp_service.execute_tool(name, args, user_id=user_id)
            content_str = json.dumps(res, ensure_ascii=False)[:8000]
            records.append({
                "id": tc_id,
                "name": name,
                "arguments": args,
                "result": res,
                "error": None,
            })
        except Exception as exc:
            err_msg = str(exc)
            logger.warning(f"MCP tool execution error for '{name}': {err_msg}")
            content_str = json.dumps({"error": err_msg}, ensure_ascii=False)
            records.append({
                "id": tc_id,
                "name": name,
                "arguments": args,
                "result": None,
                "error": err_msg,
            })

        tool_messages.append({
            "role": "tool",
            "tool_call_id": tc_id,
            "name": name,
            "content": content_str,
        })

    return records, tool_messages
