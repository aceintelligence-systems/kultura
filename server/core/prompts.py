"""
Deterministic Source Resolution & Thinking Policy Prompts for Kultura.
Pre-resolves KB/Web/General-Knowledge policy before calling the LLM so compact
reasoning models never burn token budgets debating which source to use.
"""

import re

from services.web_search import CONVERSATIONAL_PATTERN, GREETING_PATTERN, PURE_MATH_PATTERN

_FILENAME_HINT_RE = re.compile(r"[\w\-]+\.(?:pdf|docx|txt|json|md|csv)", re.IGNORECASE)

_STEP_CAPS = {
    "fast": "Output the final answer directly without <think> deliberation.",
    "low": "Keep <think> ultra-concise (at most 2-3 short bullet steps, under ~300 words).",
    "medium": "Keep <think> focused and structured (at most 4-5 concise steps).",
    "high": "Reason thoroughly in <think>, verifying key constraints without repetition.",
}


def should_retrieve_kb(
    query: str,
    kb_enabled: bool,
    has_attached_files: bool = False,
    has_session_docs: bool = False,
) -> bool:
    """
    Fast pre-filter before hitting pgvector:
    - Always runs when files were explicitly attached in this turn.
    - Runs when KB is enabled or session docs exist, UNLESS the query is pure greeting/chitchat/math.
    """
    if has_attached_files:
        return True
    if not kb_enabled and not has_session_docs:
        return False
    q = (query or "").strip()
    if len(q) < 3:
        return False
    if _FILENAME_HINT_RE.search(q):
        return True
    if GREETING_PATTERN.match(q) or CONVERSATIONAL_PATTERN.match(q) or PURE_MATH_PATTERN.match(q):
        return False
    return True


def build_thinking_directive(
    *,
    kb_enabled: bool,
    has_relevant_docs: bool,
    has_web_results: bool,
    web_enabled: bool,
    think_level: str = "medium",
) -> str:
    """
    Builds explicit, pre-resolved source and thinking-depth directives so the model
    never loops inside <think> trying to decide whether to use docs, web, or general knowledge.
    """
    lines = ["Resolved Context & Reasoning Policy:"]

    if has_relevant_docs and has_web_results:
        lines.append(
            "- Relevant uploaded document excerpts are in <context> and live web results are in <search_results>. "
            "Prioritize <context> for document-specific facts and cite [1], [2]; use <search_results> for external/current facts."
        )
    elif has_relevant_docs:
        lines.append(
            "- Relevant uploaded document excerpts are provided in <context>. "
            "Prioritize <context> and cite sources with [1], [2]. You may briefly supplement with general knowledge only if clearly distinguished."
        )
    elif has_web_results:
        lines.append(
            "- No uploaded documents match this query. Do NOT waste thought checking internal docs. "
            "Answer directly using <search_results> and cite sources with [1], [2]."
        )
    elif kb_enabled and not web_enabled:
        lines.append(
            "- No uploaded documents match this query and Web Search is OFF. "
            "Do NOT debate whether to refuse—state in 1 short sentence that uploaded documents do not cover this, "
            "then immediately answer accurately from general knowledge."
        )
    elif kb_enabled and web_enabled:
        lines.append(
            "- No uploaded documents or web results matched this query. "
            "Do NOT debate source availability—answer concisely and accurately from general knowledge."
        )
    else:
        lines.append("- Answer the user's question directly, accurately, and concisely.")

    step_rule = _STEP_CAPS.get(think_level, _STEP_CAPS["medium"])
    lines.append(f"- Thinking Depth ({think_level}): {step_rule}")
    lines.append(
        "- Anti-Loop Rule: Never repeat 'Wait', 'Actually', 'Hold on', or restate the question inside <think>. "
        "Close </think> immediately once your answer plan is clear."
    )
    return "\n".join(lines)
