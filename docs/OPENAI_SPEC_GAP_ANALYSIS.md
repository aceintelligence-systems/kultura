# Kultura vs. OpenAI Platform & Protocol Specs — Gap Analysis

This document audits Kultura's existing gateway endpoints, streaming contracts, tool orchestration, and security controls against the OpenAI platform specifications.

---

## 1. Protocol & Endpoint Alignment Matrix

| OpenAI Spec / Section | Kultura Current Implementation | Gap Status & Details |
| :--- | :--- | :--- |
| **Chat Completions API** (`POST /v1/chat/completions`, `GET /v1/models`) | `server/routers/chat.py` previously aliased `/v1/chat/completions` directly to `/api/chat/completions` | **Addressed in this upgrade**: Added `GET /v1/models` & `GET /v1/models/{model_id}`, separated `/v1/chat/completions` OpenAI wire format (`chat.completion` JSON for `stream: false`, `chat.completion.chunk` + `[DONE]` for `stream: true`, `stream_options.include_usage`), added `developer`/`tool` roles, `max_completion_tokens`, `reasoning_effort`, `response_format` (`json_object` / `json_schema`), `tools` / `tool_choice`, and auto-provider resolution when `provider` is omitted. |
| **Responses API (`POST /v1/responses`)** | Not yet implemented; `integration_templates.py` Codex snippet references `wire_api = "responses"` | **Remaining Roadmap**: Kultura currently uses session-backed Chat Completions rather than stateful `/v1/responses` item arrays (`previous_response_id`, typed `web_search_call.action.sources`, `file_search_call.results`, `reasoning.encrypted_content`, `context_management`). |
| **Responses Compact (`POST /v1/responses/compact`)** | Implemented as session-scoped `POST /api/sessions/{session_id}/compact` (`server/routers/session_compact.py`, `services/session_compactor.py`) | **Partial / Conceptual Match**: Kultura condenses older messages into a `system` checkpoint message and preserves recent turns (`keep_recent`), returning `CompactSessionResponse` (`before_tokens`, `after_tokens`, `saved_tokens`, `method`, `summary`, `messages`). It does not yet expose a stateless `/v1/responses/compact` returning opaque `response.compaction` items. |
| **Agents API (Memory, Orchestration, Errors/Recovery)** | PostgreSQL session history (`SessionModel`, `MessageModel`), cross-model context handoff (`context_manager.py`), preflight & 2-phase continuation (`chat.py`) | **Aligned for Chat**: Multi-turn persistence, role normalization, thinking stripping across models, and two-phase thinking-budget continuation are active. Multi-agent handoffs and resumable background response IDs (`background: true`) remain future work. |
| **Tools & MCP** | `docker-services/mcp/app.py`, `server/routers/mcp.py`, `server/services/mcp_service.py`, `server/services/mcp_guard.py` | **Addressed in this upgrade**: Previously MCP tools (`get_current_time`, `calculate`, `list_workspace_files`, `read_workspace_file`, `web_fetch`) were isolated to `/api/mcp/execute` and unavailable to chat models. Added `server/services/tool_loop.py` to bridge MCP tools as OpenAI `tools` and execute bounded multi-turn tool calls in chat (`event: tool_call` / `event: tool_result`), while preserving passthrough `tool_calls` for external SDK clients passing custom `tools`. |
| **Reasoning & Structured Outputs** | `ModelCapabilities` (`fast`/`low`/`medium`/`high`), `build_thinking_directive`, 2-phase continuation | **Addressed in this upgrade**: Added `reasoning_effort` mapping (`none|minimal|low|medium|high` -> Kultura think levels) and `response_format` (`json_object`, `json_schema` strict schema enforcement forwarded to llama.cpp/Ollama/LM Studio/Jan with structured prompt fallback). |
| **Production & Go Live (Keys, Rate Limits, Budgets, Safety)** | `kultura_token` HttpOnly JWT + CSRF, `kult_...` API keys (`api_keys.py`), monthly USD caps (`429`), NVML Joule meter, `KULTURA_OFFLINE`, SSRF/path guards (`mcp_guard.py`) | **Mostly Aligned / Minor Gap**: Monthly USD budget caps (`enforce_api_key_budget`) and MCP sliding-window rate limits (`30 calls / 60s`) are enforced, and non-root containers + `docker-socket-proxy` are active. Per-key RPM/TPM rate-limit headers (`X-RateLimit-*`, `Retry-After`) on `/v1/chat/completions` remain optional future hardening. |
| **Model Deprecations** | Local model discovery + `curated_models.json` (`server/data/curated_models.json`) | **Local-First Note**: Kultura routes exclusively to local/host-bridged engines by default; if cloud fallback routing is added later, `ModelCapabilities` should include a `deprecated_after` / `replacement_model_id` registry check before dispatch. |

---

## 2. Key Architectural Decisions in This Upgrade

1. **Dual-Wire Compatibility Without Breaking UI**:
   - `/api/chat/completions` continues emitting Kultura's rich UI SSE protocol (`status`, `sources`, `thinking`, `content`, `tool_call`, `tool_result`, `metrics`, `telemetry`, `done`) for the Next.js workspace.
   - `/v1/chat/completions` emits strict OpenAI Chat Completions JSON (`stream: false`) or OpenAI SSE chunks (`data: {"object": "chat.completion.chunk", ...}` + `data: [DONE]`), while still recording PostgreSQL traces, energy Joules, and API key spend.
2. **Defense-in-Depth Tool Loop**:
   - Server-side MCP execution in chat (`use_mcp_tools: true`) is bounded (`MAX_TOOL_ROUNDS = 4`) and runs exclusively through `mcp_service.execute_tool(...)`, preserving SSRF blocks, path traversal checks, `KULTURA_OFFLINE` outbound tool filtering, and per-user rate limits.
   - External OpenAI SDK callers supplying their own `tools` receive standard `finish_reason: "tool_calls"` responses so the caller's own agent runtime (Cursor, Continue, LangChain, OpenAI SDK) handles local execution.
