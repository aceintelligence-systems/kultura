import json
import logging
import re
import time
from typing import AsyncGenerator, Dict, Any, Optional, Tuple, List
from schemas.chat_schemas import AttachmentInput, ChatMessageInput

logger = logging.getLogger("kultura.normalizer")


from services.context_builder import apply_sliding_vision_window
from services.context_manager import prepare_cross_model_context


def build_provider_payload(
    messages: List[ChatMessageInput],
    model: str,
    provider: str = "ollama",
    system_prompt: Optional[str] = None,
    grounding_block: Optional[str] = None,
    enable_thinking: bool = False,
    reasoning_budget: Optional[int] = None,
    temperature: float = 0.7,
    repeat_penalty: float = 1.1,
    max_tokens: int = 1024,
    num_ctx: int = 2048,
    explicit_num_ctx: Optional[int] = None,
    target_supports_vision: bool = True,
    has_rag_sources: bool = False,
    user_id: Optional[str] = None,
    thinking_directive: Optional[str] = None,
    answer_reserve_tokens: int = 1024,
    response_format: Optional[Dict[str, Any]] = None,
    tools: Optional[List[Dict[str, Any]]] = None,
    tool_choice: Optional[Any] = None,
    parallel_tool_calls: Optional[bool] = None,
    top_p: Optional[float] = None,
    seed: Optional[int] = None,
    extra_stop: Optional[List[str]] = None,
) -> Dict[str, Any]:
    """
    Normalizes chat messages into OpenAI-compatible payload with cross-model context handoff:
    - Strips previous model's reasoning/thought traces
    - Enforces sliding vision window (last 2 image turns) and text-only image downgrade
    - Normalizes roles to strict alternation (system -> user -> assistant)
    - Injects grounding search & RAG results block if present
    - Enforces rolling sliding window against num_ctx
    """
    # Convert input messages to dict representations
    raw_msgs = []
    for m in messages:
        if isinstance(m, dict):
            raw_msgs.append(dict(m))
        else:
            raw_content = m.content
            raw_msgs.append({
                "role": m.role,
                "content": raw_content,
                "name": getattr(m, "name", None),
                "tool_call_id": getattr(m, "tool_call_id", None),
                "tool_calls": getattr(m, "tool_calls", None),
                "attachments": [
                    {
                        "id": getattr(a, "id", ""),
                        "image_id": getattr(a, "image_id", None),
                        "name": getattr(a, "name", ""),
                        "type": getattr(a, "type", ""),
                        "data": getattr(a, "data", None),
                        "image_url": getattr(a, "image_url", None),
                        "extracted_text": getattr(a, "extracted_text", None),
                    }
                    for a in (m.attachments or [])
                ] if getattr(m, "attachments", None) else None
            })

    # Apply sliding vision window (last 2 image turns) & hydrate disk-backed normalized assets
    raw_msgs = apply_sliding_vision_window(
        raw_msgs,
        target_supports_vision=target_supports_vision,
        user_id=user_id,
        max_vision_turns=2,
    )

    # Default generous context and token headroom when thinking is enabled
    effective_max_tokens = max(max_tokens, 4096) if enable_thinking else max_tokens
    effective_num_ctx = (
        explicit_num_ctx
        if explicit_num_ctx is not None
        else (max(num_ctx, 8192) if enable_thinking else num_ctx)
    )

    # Prepare normalized, thought-stripped, sliding-window context with cognitive protocol
    context_msgs = prepare_cross_model_context(
        messages=raw_msgs,
        system_prompt=system_prompt,
        grounding_block=grounding_block,
        enable_thinking=enable_thinking,
        num_ctx=effective_num_ctx,
        target_supports_vision=target_supports_vision,
        has_rag_sources=has_rag_sources,
        thinking_directive=thinking_directive,
        response_format=response_format,
    )

    formatted_messages: List[Dict[str, Any]] = []
    for msg in context_msgs:
        if msg.get("role") == "tool":
            tool_entry: Dict[str, Any] = {
                "role": "tool",
                "content": msg.get("content", ""),
            }
            if msg.get("tool_call_id"):
                tool_entry["tool_call_id"] = msg["tool_call_id"]
            if msg.get("name"):
                tool_entry["name"] = msg["name"]
            formatted_messages.append(tool_entry)
            continue

        if msg.get("raw_content_parts") and target_supports_vision:
            formatted_messages.append({
                "role": msg.get("role", "user"),
                "content": msg["raw_content_parts"],
            })
            continue

        # Check if message has image attachments
        image_attachments = [
            att for att in (msg.get("attachments") or [])
            if att.get("data") and (att.get("type", "").startswith("image/") or att.get("data", "").startswith("data:image"))
        ]

        if image_attachments:
            content_parts: List[Dict[str, Any]] = []
            if msg.get("content"):
                content_parts.append({"type": "text", "text": msg["content"]})

            for att in image_attachments:
                data_val = att.get("data", "")
                url_val = data_val if data_val.startswith("data:") else f"data:{att.get('type')};base64,{data_val}"
                content_parts.append({
                    "type": "image_url",
                    "image_url": {"url": url_val}
                })

            formatted_messages.append({
                "role": msg.get("role", "user"),
                "content": content_parts
            })
        else:
            out_msg: Dict[str, Any] = {
                "role": msg.get("role", "user"),
                "content": msg.get("content", ""),
            }
            if msg.get("tool_calls"):
                out_msg["tool_calls"] = msg["tool_calls"]
            formatted_messages.append(out_msg)

    # Always reserve answer_reserve_tokens OUTSIDE the think_budget so thinking cannot starve the answer.
    if enable_thinking and reasoning_budget and reasoning_budget > 0:
        min_total = reasoning_budget + max(256, answer_reserve_tokens)
        if effective_max_tokens < min_total:
            effective_max_tokens = min_total

    stop_tokens = [
        "<|im_end|>",
        "<|endoftext|>",
        "### Reference Information",
        "### Reference Information:",
        "User Question:",
        "<search_results>",
        "</search_results>",
        "<grounding_instructions>",
        "</grounding_instructions>",
    ]
    if extra_stop:
        for s in extra_stop:
            if s and s not in stop_tokens:
                stop_tokens.append(s)

    payload: Dict[str, Any] = {
        "model": model,
        "messages": formatted_messages,
        "temperature": temperature,
        "max_tokens": effective_max_tokens,
        "repeat_penalty": repeat_penalty,
        "presence_penalty": 0.1,
        "frequency_penalty": 0.1,
        "stream": True,
        "stop": stop_tokens,
        "options": {
            "num_ctx": effective_num_ctx,
            "num_predict": effective_max_tokens,
            "temperature": temperature,
            "repeat_penalty": repeat_penalty,
            "stop": stop_tokens,
        },
    }
    if top_p is not None:
        payload["top_p"] = top_p
        payload["options"]["top_p"] = top_p
    if seed is not None:
        payload["seed"] = seed
        payload["options"]["seed"] = seed
    if response_format is not None:
        payload["response_format"] = response_format
    if tools:
        payload["tools"] = tools
        if tool_choice is not None:
            payload["tool_choice"] = tool_choice
        if parallel_tool_calls is not None:
            payload["parallel_tool_calls"] = parallel_tool_calls

    # 2. Thinking / Reasoning configuration per provider
    if not enable_thinking or (reasoning_budget is not None and reasoning_budget == 0):
        # Disable thinking across engines
        if provider in ("llamacpp", "koboldcpp"):
            payload["chat_template_kwargs"] = {"enable_thinking": False}
            payload["reasoning_budget"] = 0
        elif provider == "ollama":
            payload["think"] = False
            payload["options"]["think"] = False
    else:
        # Enable unconstrained or budgeted thinking
        if provider in ("llamacpp", "koboldcpp"):
            payload["chat_template_kwargs"] = {"enable_thinking": True}
            if reasoning_budget and reasoning_budget > 0:
                payload["reasoning_budget"] = reasoning_budget
        elif provider == "ollama":
            payload["think"] = True

    return payload


def estimate_prompt_tokens(payload: Dict[str, Any]) -> int:
    """Estimate prompt tokens from the actual finalized provider payload when upstream omits usage."""
    total = 0
    for msg in payload.get("messages", []) or []:
        content = msg.get("content")
        text = ""
        if isinstance(content, str):
            text = content
        elif isinstance(content, list):
            parts: List[str] = []
            for part in content:
                if isinstance(part, dict) and part.get("type") == "text":
                    parts.append(str(part.get("text") or ""))
            text = "\n".join(parts)
        if text:
            total += max(1, int(len(text) / 3.8))
    return max(total, 1)


PROMPT_LEAK_REGEX = re.compile(
    r"^[\s\n]*(?:<search_results[\s\S]*?</search_results>|<grounding_instructions>[\s\S]*?</grounding_instructions>|"
    r"### Reference Information[\s\S]*?User Question:\s*|User Question:\s*|"
    r"<context>[\s\S]*?</context>|<doc[\s\S]*?</doc>)",
    re.IGNORECASE,
)


class StreamNormalizer:
    """
    Normalizes divergent SSE outputs across Ollama, llama.cpp, KoboldCpp, LM Studio, and Jan.
    Separates reasoning_content and inline <think> tags into distinct SSE events.
    Calculates live TTFT and tokens/sec telemetry.
    """

    def __init__(self, provider: str, model: str, think_budget: Optional[int] = None):
        self.provider = provider
        self.model = model
        self.think_budget = think_budget
        self.start_time = time.perf_counter()
        self.first_token_time: Optional[float] = None
        self.ttft_ms: float = 0.0

        self.full_content: List[str] = []
        self.full_thinking: List[str] = []
        self.thinking_duration_ms: int = 0
        self.thinking_start_time: Optional[float] = None

        self.in_think_tag: bool = False
        self.partial_tag_buffer: str = ""

        self.in_prompt_leakage: bool = False
        self.leakage_buffer: str = ""

        self.thinking_tokens: int = 0
        self.completion_tokens: int = 0
        self.prompt_tokens: int = 0
        self.tool_calls: List[Dict[str, Any]] = []
        self.finish_reason: Optional[str] = None

    def _estimate_tokens(self, text: str) -> int:
        if not text:
            return 0
        # Standard heuristic ~ 1 token per 3.8 chars or word count based
        return max(1, int(len(text) / 3.8))

    def _filter_leakage(self, text: str) -> str:
        if not text:
            return ""
        if not self.full_content:
            text = PROMPT_LEAK_REGEX.sub("", text)
            text = re.sub(
                r"^[\s\n]*(?:<search_results[^>]*>|<grounding_instructions>|### Reference Information[^\n]*|User Question:)",
                "",
                text,
                flags=re.IGNORECASE,
            ).lstrip()
        return text

    async def normalize_stream(
        self, raw_stream: AsyncGenerator[str, None]
    ) -> AsyncGenerator[Tuple[str, str, Dict[str, Any]], None]:
        """
        Yields (event_name, data_json_string, metrics_snapshot)
        Handles per-chunk streaming, thinking separation, timeout safety, and token limits.
        """
        import httpx
        import asyncio

        try:
            async for raw_line in raw_stream:
                line = raw_line.strip()
                if not line:
                    continue

                if line.startswith("data:"):
                    data_str = line[5:].strip()
                else:
                    data_str = line

                if data_str == "[DONE]":
                    break

                try:
                    chunk = json.loads(data_str)
                except json.JSONDecodeError:
                    continue

                # Record TTFT on first chunk with tokens
                now = time.perf_counter()
                if self.first_token_time is None:
                    self.first_token_time = now
                    self.ttft_ms = round((now - self.start_time) * 1000, 2)

                # Check provider usage if provided
                usage = chunk.get("usage")
                if usage:
                    self.prompt_tokens = int(usage.get("prompt_tokens") or self.prompt_tokens)
                    self.completion_tokens = int(usage.get("completion_tokens") or self.completion_tokens)

                choices = chunk.get("choices", [])
                if not choices:
                    continue

                # Guard: Detect if model reached max token limit while still inside thinking tags
                finish_reason = choices[0].get("finish_reason")
                if finish_reason:
                    self.finish_reason = finish_reason
                if finish_reason in ("length", "max_tokens"):
                    if self.in_think_tag:
                        self.in_think_tag = False
                    if not self.full_content and not self.tool_calls:
                        if self.think_budget is not None and (self.thinking_tokens > 0 or self.full_thinking):
                            if hasattr(raw_stream, "aclose"):
                                await raw_stream.aclose()
                            metrics_snap = self.get_metrics_snapshot()
                            yield (
                                "think_budget_reached",
                                json.dumps({
                                    "think_tokens": self.thinking_tokens,
                                    "think_budget": self.think_budget,
                                    "metrics": metrics_snap,
                                }),
                                metrics_snap,
                            )
                            return
                        notice = (
                            "\n\n⚠️ Model reached its token limit while thinking and did not produce a final answer. "
                            "Try switching to ⚡ Fast mode or lowering the Think budget."
                        )
                        self.full_content.append(notice)
                        metrics_snap = self.get_metrics_snapshot()
                        yield ("content", json.dumps({"chunk": notice, "metrics": metrics_snap}), metrics_snap)
                    break

                delta = choices[0].get("delta", {})

                # 0. Accumulate OpenAI-compatible tool_calls deltas
                tc_deltas = delta.get("tool_calls")
                if isinstance(tc_deltas, list) and tc_deltas:
                    for tc in tc_deltas:
                        if not isinstance(tc, dict):
                            continue
                        idx = int(tc.get("index", 0))
                        while len(self.tool_calls) <= idx:
                            self.tool_calls.append({
                                "id": f"call_{idx}",
                                "type": "function",
                                "function": {"name": "", "arguments": ""},
                            })
                        entry = self.tool_calls[idx]
                        if tc.get("id"):
                            entry["id"] = tc["id"]
                        if tc.get("type"):
                            entry["type"] = tc["type"]
                        fn = tc.get("function") or {}
                        if fn.get("name"):
                            entry["function"]["name"] = fn["name"]
                        if fn.get("arguments"):
                            entry["function"]["arguments"] += str(fn["arguments"])
                    metrics_snap = self.get_metrics_snapshot()
                    yield ("tool_call_delta", json.dumps(tc_deltas), metrics_snap)

                # 1. Check native reasoning / reasoning_content / thinking fields (Ollama/llama.cpp/DeepSeek)
                reasoning = delta.get("reasoning") or delta.get("reasoning_content") or delta.get("thinking")
                if reasoning:
                    if self.thinking_start_time is None:
                        self.thinking_start_time = now
                    self.full_thinking.append(reasoning)
                    self.thinking_tokens += self._estimate_tokens(reasoning)
                    elapsed_thinking = int((now - self.thinking_start_time) * 1000)
                    self.thinking_duration_ms = elapsed_thinking

                    metrics_snap = self.get_metrics_snapshot()
                    yield (
                        "thinking",
                        json.dumps({"chunk": reasoning, "duration_ms": elapsed_thinking, "metrics": metrics_snap}),
                        metrics_snap,
                    )
                    if (
                        self.think_budget
                        and self.think_budget > 0
                        and not self.full_content
                        and self.thinking_tokens >= self.think_budget
                    ):
                        if hasattr(raw_stream, "aclose"):
                            await raw_stream.aclose()
                        self.in_think_tag = False
                        yield (
                            "think_budget_reached",
                            json.dumps({
                                "think_tokens": self.thinking_tokens,
                                "think_budget": self.think_budget,
                                "metrics": metrics_snap,
                            }),
                            metrics_snap,
                        )
                        return

                # 2. Check delta.content and handle inline <think>...</think>
                content = delta.get("content")
                if content:
                    # Process string through <think> parser
                    combined = self.partial_tag_buffer + content
                    self.partial_tag_buffer = ""

                    # Detect and intercept prompt template echo (<search_results>, <grounding_instructions>, User Question:)
                    if not self.full_content and not self.in_prompt_leakage:
                        if re.search(r"^\s*(?:<search_results|### Reference Information|<grounding_instructions|User Question:)", combined, re.IGNORECASE):
                            self.in_prompt_leakage = True

                    if self.in_prompt_leakage:
                        self.leakage_buffer += combined
                        combined = ""
                        m = re.search(
                            r"(?:</grounding_instructions>\s*(?:User Question:[^\n]*\n?)?|User Question:[^\n]*\n|### Reference Information[\s\S]*?User Question:[^\n]*\n)",
                            self.leakage_buffer,
                            re.IGNORECASE,
                        )
                        if m:
                            combined = self.leakage_buffer[m.end():]
                            self.leakage_buffer = ""
                            self.in_prompt_leakage = False
                        else:
                            continue

                    OPEN_TAG_PREFIXES = ("<think", "<thin", "<thi", "<th", "<t", "<")
                    CLOSE_TAG_PREFIXES = ("</think", "</thin", "</thi", "</th", "</t", "</", "<")

                    while combined:
                        if not self.in_think_tag:
                            if "<think>" in combined:
                                before, after = combined.split("<think>", 1)
                                before = self._filter_leakage(before)
                                if before:
                                    self.full_content.append(before)
                                    self.completion_tokens += self._estimate_tokens(before)
                                    metrics_snap = self.get_metrics_snapshot()
                                    yield ("content", json.dumps({"chunk": before, "metrics": metrics_snap}), metrics_snap)

                                self.in_think_tag = True
                                if self.thinking_start_time is None:
                                    self.thinking_start_time = now
                                combined = after
                            elif any(combined.endswith(p) for p in OPEN_TAG_PREFIXES):
                                matched_p = next(p for p in OPEN_TAG_PREFIXES if combined.endswith(p))
                                idx = len(combined) - len(matched_p)
                                self.partial_tag_buffer = combined[idx:]
                                regular = self._filter_leakage(combined[:idx])
                                if regular:
                                    self.full_content.append(regular)
                                    self.completion_tokens += self._estimate_tokens(regular)
                                    metrics_snap = self.get_metrics_snapshot()
                                    yield ("content", json.dumps({"chunk": regular, "metrics": metrics_snap}), metrics_snap)
                                break
                            else:
                                regular = self._filter_leakage(combined)
                                if regular:
                                    self.full_content.append(regular)
                                    self.completion_tokens += self._estimate_tokens(regular)
                                    metrics_snap = self.get_metrics_snapshot()
                                    yield ("content", json.dumps({"chunk": regular, "metrics": metrics_snap}), metrics_snap)
                                combined = ""
                        else:
                            if "</think>" in combined:
                                thought, after = combined.split("</think>", 1)
                                if thought:
                                    self.full_thinking.append(thought)
                                    self.thinking_tokens += self._estimate_tokens(thought)
                                    elapsed_thinking = int((now - (self.thinking_start_time or now)) * 1000)
                                    self.thinking_duration_ms = elapsed_thinking
                                    metrics_snap = self.get_metrics_snapshot()
                                    yield (
                                        "thinking",
                                        json.dumps({"chunk": thought, "duration_ms": elapsed_thinking, "metrics": metrics_snap}),
                                        metrics_snap,
                                    )
                                self.in_think_tag = False
                                combined = after
                            elif any(combined.endswith(p) for p in CLOSE_TAG_PREFIXES):
                                matched_p = next(p for p in CLOSE_TAG_PREFIXES if combined.endswith(p))
                                idx = len(combined) - len(matched_p)
                                self.partial_tag_buffer = combined[idx:]
                                thought = combined[:idx]
                                if thought:
                                    self.full_thinking.append(thought)
                                    self.thinking_tokens += self._estimate_tokens(thought)
                                    elapsed_thinking = int((now - (self.thinking_start_time or now)) * 1000)
                                    self.thinking_duration_ms = elapsed_thinking
                                    metrics_snap = self.get_metrics_snapshot()
                                    yield (
                                        "thinking",
                                        json.dumps({"chunk": thought, "duration_ms": elapsed_thinking, "metrics": metrics_snap}),
                                        metrics_snap,
                                    )
                                break
                            else:
                                self.full_thinking.append(combined)
                                self.thinking_tokens += self._estimate_tokens(combined)
                                elapsed_thinking = int((now - (self.thinking_start_time or now)) * 1000)
                                self.thinking_duration_ms = elapsed_thinking
                                metrics_snap = self.get_metrics_snapshot()
                                yield (
                                    "thinking",
                                    json.dumps({"chunk": combined, "duration_ms": elapsed_thinking, "metrics": metrics_snap}),
                                    metrics_snap,
                                )
                                combined = ""
                        if (
                            self.think_budget
                            and self.think_budget > 0
                            and self.in_think_tag
                            and not self.full_content
                            and self.thinking_tokens >= self.think_budget
                        ):
                            if hasattr(raw_stream, "aclose"):
                                await raw_stream.aclose()
                            self.in_think_tag = False
                            self.partial_tag_buffer = ""
                            yield (
                                "think_budget_reached",
                                json.dumps({
                                    "think_tokens": self.thinking_tokens,
                                    "think_budget": self.think_budget,
                                    "metrics": metrics_snap,
                                }),
                                metrics_snap,
                            )
                            return

            # Flush any trailing buffered characters
            if self.partial_tag_buffer:
                metrics_snap = self.get_metrics_snapshot()
                if self.in_think_tag:
                    self.full_thinking.append(self.partial_tag_buffer)
                    yield (
                        "thinking",
                        json.dumps({"chunk": self.partial_tag_buffer, "duration_ms": self.thinking_duration_ms, "metrics": metrics_snap}),
                        metrics_snap,
                    )
                else:
                    self.full_content.append(self.partial_tag_buffer)
                    yield ("content", json.dumps({"chunk": self.partial_tag_buffer, "metrics": metrics_snap}), metrics_snap)
                self.partial_tag_buffer = ""

            # If the stream ended while still in think tag (KoboldCpp or EOF before </think>)
            if self.in_think_tag:
                self.in_think_tag = False

            # If the model produced NO answer content (and NO tool calls)
            # Signal think_budget_reached (when budgeted thinking occurred) or retry-needed.
            if not self.full_content and not self.tool_calls:
                if self.thinking_tokens > 0 or self.full_thinking:
                    metrics_snap = self.get_metrics_snapshot()
                    if self.think_budget is not None and self.think_budget > 0:
                        yield (
                            "think_budget_reached",
                            json.dumps({
                                "think_tokens": self.thinking_tokens,
                                "think_budget": self.think_budget,
                                "metrics": metrics_snap,
                            }),
                            metrics_snap,
                        )
                        return
                    yield (
                        "retry_needed",
                        json.dumps({
                            "reason": "empty_response_after_thinking",
                            "message": "Model produced thinking tokens but no final answer. Retrying with higher temperature...",
                            "metrics": metrics_snap,
                        }),
                        metrics_snap,
                    )
                else:
                    metrics_snap = self.get_metrics_snapshot()
                    yield (
                        "retry_needed",
                        json.dumps({
                            "reason": "empty_response",
                            "message": "Upstream engine returned an empty response. Retrying with higher temperature...",
                            "metrics": metrics_snap,
                        }),
                        metrics_snap,
                    )

        except httpx.ReadTimeout:
            logger.warning("Upstream LLM engine read timeout (no tokens received for 60s).")
            timeout_msg = "\n\n[Generation timed out: No tokens received from engine for 60 seconds.]"
            self.full_content.append(timeout_msg)
            self.in_think_tag = False
            metrics_snap = self.get_metrics_snapshot()
            yield ("content", json.dumps({"chunk": timeout_msg, "metrics": metrics_snap}), metrics_snap)
        except asyncio.CancelledError:
            logger.info("Chat stream was cancelled by client abort.")
            self.in_think_tag = False
            raise
        except Exception as e:
            logger.error(f"Error during stream normalization: {e}")
            err_msg = f"\n\n[Stream interrupted: {str(e)}]"
            self.full_content.append(err_msg)
            self.in_think_tag = False
            metrics_snap = self.get_metrics_snapshot()
            yield ("content", json.dumps({"chunk": err_msg, "metrics": metrics_snap}), metrics_snap)

    def get_metrics_snapshot(self) -> Dict[str, Any]:
        now = time.perf_counter()
        total_duration = now - self.start_time
        gen_duration = now - (self.first_token_time or now)

        total_generated = self.completion_tokens + self.thinking_tokens
        tok_per_sec = round(total_generated / max(gen_duration, 0.05), 1) if total_generated > 0 else 0.0

        return {
            "provider": self.provider,
            "model": self.model,
            "prompt_tokens": self.prompt_tokens,
            "thinking_tokens": self.thinking_tokens,
            "completion_tokens": self.completion_tokens,
            "total_tokens": self.prompt_tokens + total_generated,
            "tokens_per_sec": tok_per_sec,
            "ttft_ms": self.ttft_ms,
            "total_duration_ms": round(total_duration * 1000, 1),
            "thinking_duration_ms": self.thinking_duration_ms,
        }
