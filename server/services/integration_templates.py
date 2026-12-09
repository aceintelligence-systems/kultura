"""
Kultura Backend-Driven Coding Agents Integration Manifests
Generates valid JSON, TOML, and ENV setup snippets plus autonomous setup prompts
derived dynamically from request/gateway URL, live model inventory, and selected API key.
"""

import json
import re
from typing import Any, Dict, List, Optional

from config import settings
from services.provider_manager import provider_manager

DEFAULT_KEY_PLACEHOLDER = "kult_live_YOUR_API_KEY"
CODING_PREF_KEYWORDS = ("coder", "qwen3.5", "deepseek", "llama", "gemma")


def _pick_default_model(models: List[Dict[str, Any]]) -> str:
    active = [m["id"] for m in models if m.get("is_active")]
    for pool in (active, [m["id"] for m in models]):
        for kw in CODING_PREF_KEYWORDS:
            hit = next((mid for mid in pool if kw in mid.lower()), None)
            if hit:
                return hit
    return active[0] if active else (models[0]["id"] if models else "qwen3.5:4b")


def _sanitize_key_preview(raw_key: Optional[str]) -> str:
    cleaned = re.sub(r"[^A-Za-z0-9_.-]", "", (raw_key or "").strip())
    return cleaned[:128] if cleaned else DEFAULT_KEY_PLACEHOLDER


async def build_coding_agents_manifest(request_base_url: str, api_key_preview: Optional[str] = None) -> Dict[str, Any]:
    base_url = (settings.PUBLIC_GATEWAY_URL or request_base_url or "http://localhost:8000").rstrip("/")
    api_key = _sanitize_key_preview(api_key_preview)
    live_models = await provider_manager.list_all_available_models()
    model_ids = [m["id"] for m in live_models] or ["qwen3.5:4b", "qwen2.5-coder:7b"]
    default_model = _pick_default_model(live_models)

    cursor_cfg = json.dumps(
        {
            "openaiBaseUrl": f"{base_url}/v1",
            "apiKey": api_key,
            "models": model_ids[:6],
        },
        indent=2,
    )
    claude_cfg = json.dumps(
        {
            "env": {
                "ANTHROPIC_BASE_URL": base_url,
                "ANTHROPIC_AUTH_TOKEN": api_key,
                "ANTHROPIC_MODEL": default_model,
            }
        },
        indent=2,
    )
    gemini_cfg = "\n".join([
        f'GOOGLE_GEMINI_BASE_URL="{base_url}/v1"',
        f'GEMINI_API_KEY="{api_key}"',
        f'OPENAI_API_BASE="{base_url}/v1"',
        f'OPENAI_API_KEY="{api_key}"',
        f'GEMINI_MODEL="{default_model}"',
    ])
    codex_cfg = "\n".join([
        f'model = "{default_model}"',
        'model_provider = "kultura"',
        "",
        "[model_providers.kultura]",
        'name = "Kultura Local Gateway"',
        f'base_url = "{base_url}/v1"',
        'wire_api = "responses"',
        'env_key = "KULTURA_API_KEY"',
    ])
    cline_cfg = json.dumps(
        {
            "models": [
                {
                    "title": f"Kultura · {default_model}",
                    "provider": "openai",
                    "model": default_model,
                    "apiBase": f"{base_url}/v1",
                    "apiKey": api_key,
                }
            ]
        },
        indent=2,
    )

    agents = [
        {
            "id": "cursor",
            "name": "Cursor IDE",
            "description": "Route Cursor Composer & Agent workflows through your sovereign OpenAI-compatible gateway.",
            "protocol": "OpenAI API Compatible",
            "endpoint": f"{base_url}/v1",
            "auth_header": "Authorization: Bearer <key>",
            "default_model": default_model,
            "config_format": "json",
            "config_snippet": cursor_cfg,
            "agent_setup_prompt": (
                f"Configure Cursor's OpenAI override settings: set OpenAI Base URL to '{base_url}/v1', "
                f"API Key to '{api_key}', and add default model '{default_model}' "
                f"(available: {', '.join(model_ids[:5])})."
            ),
        },
        {
            "id": "claude-code",
            "name": "Claude Code CLI",
            "description": "Point Claude Code CLI's Anthropic Messages adapter directly at Kultura without editing source code.",
            "protocol": "Anthropic Messages API",
            "endpoint": base_url,
            "auth_header": "x-api-key / Authorization Bearer",
            "default_model": default_model,
            "config_format": "json",
            "config_snippet": claude_cfg,
            "agent_setup_prompt": (
                f"Update ~/.claude/settings.json by merging this exact env block so Claude Code routes to Kultura:\n"
                f"{claude_cfg}\nKeep all existing non-conflicting keys intact."
            ),
        },
        {
            "id": "gemini-cli",
            "name": "Gemini CLI",
            "description": "Use Kultura models via Gemini / OpenAI-compatible environment overrides or project .env.",
            "protocol": "Gemini / OpenAI Compatible",
            "endpoint": f"{base_url}/v1",
            "auth_header": "Authorization: Bearer <key>",
            "default_model": default_model,
            "config_format": "env",
            "config_snippet": gemini_cfg,
            "agent_setup_prompt": (
                f"Configure my Gemini CLI / OpenCode provider to use custom endpoint '{base_url}/v1', "
                f"model '{default_model}', and API key '{api_key}'. Save these variables in .env or provider settings:\n{gemini_cfg}"
            ),
        },
        {
            "id": "codex-cli",
            "name": "OpenAI Codex CLI",
            "description": "Register Kultura as the default custom model_provider in ~/.codex/config.toml.",
            "protocol": "OpenAI Responses / Chat API",
            "endpoint": f"{base_url}/v1",
            "auth_header": "KULTURA_API_KEY env var",
            "default_model": default_model,
            "config_format": "toml",
            "config_snippet": codex_cfg,
            "agent_setup_prompt": (
                f"Write the following configuration to ~/.codex/config.toml and instruct me to run "
                f"`export KULTURA_API_KEY=\"{api_key}\"`:\n\n{codex_cfg}"
            ),
        },
        {
            "id": "cline-continue",
            "name": "Cline / Continue.dev",
            "description": "Configure Cline or Continue.dev (~/.continue/config.json) against Kultura's OpenAI endpoint.",
            "protocol": "OpenAI API Compatible",
            "endpoint": f"{base_url}/v1",
            "auth_header": "Authorization: Bearer <key>",
            "default_model": default_model,
            "config_format": "json",
            "config_snippet": cline_cfg,
            "agent_setup_prompt": (
                f"Update ~/.continue/config.json (or Cline OpenAI-compatible settings) using apiBase '{base_url}/v1', "
                f"apiKey '{api_key}', and model '{default_model}':\n{cline_cfg}"
            ),
        },
    ]

    return {
        "base_url": base_url,
        "default_model": default_model,
        "available_models": model_ids,
        "agents": agents,
    }
