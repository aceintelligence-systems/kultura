import logging
import re
from typing import Any, Dict, List, Optional

logger = logging.getLogger("kultura.services.context_manager")

DEFAULT_ASSISTANT_SYSTEM_PROMPT = (
    "You are Kultura, a helpful, direct, and concise local AI assistant. "
    "Answer the user's request clearly without unnecessary filler."
)


def strip_thinking_tags(text: str) -> str:
    """
    Strips <think>...</think> and </think> tags along with their internal reasoning
    from assistant message content so reasoning from Model A does not pollute
    or overflow Model B's context window.
    """
    if not text:
        return ""
    # Strip complete or unclosed <think> blocks (up to </think> or end of string)
    cleaned = re.sub(r"<think>(?:.*?</think>|.*$)", "", text, flags=re.DOTALL)
    # Strip any dangling </think> tags
    cleaned = re.sub(r"</?think>", "", cleaned)
    return cleaned.strip()


def normalize_roles(messages: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """
    Normalizes a message sequence to guarantee strict alternation:
    system (optional, start only) -> user -> assistant -> user ...
    Consecutive same-role messages are merged with double newlines
    so strict Jinja chat templates (like llama.cpp, Gemma, Qwen) never fail with 400.
    """
    if not messages:
        return []

    system_parts: List[str] = []
    dialogue: List[Dict[str, Any]] = []

    for msg in messages:
        role = msg.get("role", "user")
        raw_content = msg.get("content", "")
        if isinstance(raw_content, list):
            # Extract text representation while preserving multimodal list if needed later
            content = "\n".join(
                str(p.get("text") or "") for p in raw_content if isinstance(p, dict) and p.get("type") == "text"
            )
        else:
            content = str(raw_content or "")

        if role in ("system", "developer"):
            if content.strip():
                system_parts.append(content.strip())
        elif role == "tool":
            dialogue.append({
                "role": "tool",
                "tool_call_id": msg.get("tool_call_id"),
                "name": msg.get("name"),
                "content": content,
            })
        else:
            has_tool_calls = bool(msg.get("tool_calls"))
            clean_content = strip_thinking_tags(content) if role == "assistant" else content
            if not clean_content.strip() and role == "assistant" and not has_tool_calls:
                continue

            if dialogue and dialogue[-1]["role"] == role and not has_tool_calls and not dialogue[-1].get("tool_calls"):
                # Merge consecutive same-role messages
                dialogue[-1]["content"] = f"{dialogue[-1]['content']}\n\n{clean_content}".strip()
                if msg.get("attachments"):
                    existing_atts = dialogue[-1].get("attachments", []) or []
                    dialogue[-1]["attachments"] = existing_atts + msg.get("attachments", [])
            else:
                entry: Dict[str, Any] = {
                    "role": role,
                    "content": clean_content.strip(),
                    "attachments": msg.get("attachments"),
                }
                if has_tool_calls:
                    entry["tool_calls"] = msg["tool_calls"]
                if isinstance(raw_content, list):
                    entry["raw_content_parts"] = raw_content
                dialogue.append(entry)

    # Ensure dialogue starts with 'user'
    while dialogue and dialogue[0]["role"] != "user":
        dialogue.pop(0)

    # Reconstruct with single optional system prompt at start
    result: List[Dict[str, Any]] = []
    if system_parts:
        result.append({"role": "system", "content": "\n\n".join(system_parts)})

    result.extend(dialogue)
    return result


def apply_sliding_window(
    messages: List[Dict[str, Any]],
    num_ctx: int = 2048,
    budget_ratio: float = 0.75,
    summarize_dropped: bool = False,
) -> List[Dict[str, Any]]:
    """
    Enforces a token-budget sliding window estimating ~4 chars/token.
    Keeps the system message and the most recent dialogue turns fitting the budget.
    When summarize_dropped=True, injects a compact recap of evicted turns into system_msg.
    """
    if not messages:
        return []

    max_char_budget = int(num_ctx * budget_ratio * 4)
    system_msg: Optional[Dict[str, Any]] = None
    dialogue_turns: List[Dict[str, Any]] = []

    for m in messages:
        if m.get("role") == "system":
            system_msg = m
        else:
            dialogue_turns.append(m)

    system_chars = len(system_msg.get("content", "")) if system_msg else 0
    available_chars = max(500, max_char_budget - system_chars)
    total_dialogue_chars = sum(len(t.get("content", "")) for t in dialogue_turns)
    summary_reserve = 450 if (summarize_dropped and total_dialogue_chars > available_chars) else 0
    effective_available = max(500, available_chars - summary_reserve)

    retained_turns: List[Dict[str, Any]] = []
    current_chars = 0
    for turn in reversed(dialogue_turns):
        turn_len = len(turn.get("content", ""))
        if retained_turns and (current_chars + turn_len > effective_available):
            break
        retained_turns.append(turn)
        current_chars += turn_len

    retained_turns.reverse()
    dropped_count = max(0, len(dialogue_turns) - len(retained_turns))
    while retained_turns and retained_turns[0]["role"] != "user":
        retained_turns.pop(0)
        dropped_count += 1

    if summarize_dropped and dropped_count > 0:
        dropped_slice = dialogue_turns[: min(dropped_count, len(dialogue_turns))]
        recap_lines = [
            f"- {dm.get('role', 'user')}: {' '.join((dm.get('content') or '').split())[:100]}"
            for dm in dropped_slice[-4:]
            if (dm.get("content") or "").strip()
        ]
        if recap_lines:
            rolling_note = "[Rolling Context Summary of Earlier Turns]:\n" + "\n".join(recap_lines)
            existing = system_msg.get("content", "") if system_msg else ""
            system_msg = {
                "role": "system",
                "content": f"{existing}\n\n{rolling_note}".strip() if existing else rolling_note,
            }

    result: List[Dict[str, Any]] = []
    if system_msg:
        result.append(system_msg)
    result.extend(retained_turns)
    return result


COGNITIVE_REASONING_PROTOCOL = (
    "Metacognitive & Reasoning Directives:\n"
    "1. Strict Grounding: Anchor all intermediate deduction strictly in verified facts, provided search results, "
    "or domain ground truth. Never invent statistics, citations, synthetic URLs, or ungrounded claims.\n"
    "2. Epistemic Honesty: Maintain absolute truthfulness regarding knowledge boundaries. If a fact is uncertain "
    "or missing from the available context, acknowledge the gap directly instead of attempting to guess or confabulate.\n"
    "3. Forward Momentum & Anti-Looping: Progress through logical steps decisively. Once a premise or constraint has "
    "been checked and verified, commit to the deduction. Do NOT loop or second-guess the same point in circular self-doubt.\n"
    "4. Decisive Synthesis: Conclude the thinking phase as soon as the core solution is verified, and immediately output "
    "the clear, substantiated final answer."
)


def _strip_unsupported_images(messages: List[Dict[str, Any]], target_supports_vision: bool) -> List[Dict[str, Any]]:
    if target_supports_vision:
        return messages
    sanitized: List[Dict[str, Any]] = []
    for m in messages:
        atts = m.get("attachments") or []
        img_names = [a.get("name", "image") for a in atts if a.get("type", "").startswith("image/") or (a.get("data") or "").startswith("data:image")]
        if img_names:
            non_img = [a for a in atts if a.get("name") not in img_names]
            note = f"\n[Image attachment converted for text-only model: {', '.join(img_names)}]"
            sanitized.append({**m, "content": f"{m.get('content', '')}{note}".strip(), "attachments": non_img or None})
        else:
            sanitized.append(m)
    return sanitized


def prepare_cross_model_context(
    messages: List[Dict[str, Any]],
    system_prompt: Optional[str] = None,
    grounding_block: Optional[str] = None,
    enable_thinking: bool = False,
    num_ctx: int = 4096,
    target_supports_vision: bool = True,
    has_rag_sources: bool = False,
    thinking_directive: Optional[str] = None,
    response_format: Optional[Dict[str, Any]] = None,
) -> List[Dict[str, Any]]:
    """
    Full pipeline for seamless cross-model context handoff:
    1. Injects custom system prompt, cognitive reasoning protocol, resolved source policy, web & RAG grounding rules
    2. Converts image payloads cleanly when switching to a text-only model
    3. Strips chain-of-thought from prior assistant turns & normalizes strict role alternation
    4. Applies rolling compaction summary when history exceeds target num_ctx budget
    """
    working_messages = _strip_unsupported_images(list(messages), target_supports_vision)

    system_parts: List[str] = []
    if system_prompt and system_prompt.strip():
        system_parts.append(system_prompt.strip())
    elif enable_thinking:
        system_parts.append("You are Kultura, a high-precision reasoning AI.")
    else:
        # Normalize the default assistant persona across heterogeneous local models
        # so switching engines does not silently change tone or verbosity.
        system_parts.append(DEFAULT_ASSISTANT_SYSTEM_PROMPT)

    if enable_thinking:
        system_parts.append(COGNITIVE_REASONING_PROTOCOL)

    if thinking_directive and thinking_directive.strip():
        system_parts.append(thinking_directive.strip())

    if has_rag_sources:
        from services.rag_grounding import RAG_GROUNDING_SYSTEM_RULES
        system_parts.append(RAG_GROUNDING_SYSTEM_RULES)

    if grounding_block and grounding_block.strip():
        from services.web_search import GROUNDING_SYSTEM_RULES
        system_parts.append(GROUNDING_SYSTEM_RULES)

    if response_format and isinstance(response_format, dict):
        rf_type = response_format.get("type")
        if rf_type == "json_object":
            system_parts.append("Output Format Constraint: Respond ONLY with a valid JSON object (no markdown fences or prose).")
        elif rf_type == "json_schema":
            import json as _json
            js_obj = response_format.get("json_schema") or {}
            schema_def = js_obj.get("schema")
            schema_txt = _json.dumps(schema_def) if schema_def else "{}"
            system_parts.append(
                f"Output Format Constraint: Respond ONLY with valid JSON conforming strictly to this JSON Schema (no markdown fences or extra prose):\n{schema_txt[:2000]}"
            )

    effective_system = "\n\n".join(system_parts).strip()
    if effective_system:
        working_messages.insert(0, {"role": "system", "content": effective_system})

    normalized = normalize_roles(working_messages)

    # Inject RAG grounding block as a dedicated system message (never inside user content)
    # so base/instruct models treat retrieved excerpts as passive context, not text to echo.
    if grounding_block and grounding_block.strip():
        grounding_system = {
            "role": "system",
            "content": grounding_block.strip(),
        }
        # Insert after the primary system message, before dialogue
        if normalized and normalized[0]["role"] == "system":
            normalized.insert(1, grounding_system)
        else:
            normalized.insert(0, grounding_system)

    return apply_sliding_window(
        normalized, num_ctx=num_ctx, budget_ratio=0.75, summarize_dropped=True
    )
