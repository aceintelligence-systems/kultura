import asyncio
import json
import logging
import time
import uuid
from datetime import datetime
from typing import AsyncGenerator, List, Dict, Any, Optional
from fastapi import APIRouter, HTTPException, Depends
from fastapi.responses import StreamingResponse
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from constants import (
    COST_PER_1K_PROMPT_TOKENS_USD,
    COST_PER_1K_COMPLETION_TOKENS_USD,
    STATUS_OK,
    STATUS_ERROR,
    INTENT_CODE_AGENT,
    INTENT_SEARCH_GROUNDED,
    INTENT_CHAT,
)
from database import get_db, async_session_factory
from models import (
    SessionModel,
    MessageModel,
    MessageMetricsModel,
    UserModel,
    RequestTraceModel,
    UsageLedgerModel,
)
from schemas.chat_schemas import ChatCompletionRequest
from services.auth import get_current_user
from services.joule_meter import joule_meter
from services.mcp_service import mcp_service
from services.orchestrator import orchestrator
from services.providers import get_provider
from services.slot_manager import acquire_with_updates, slot_manager
from services.model_state import ModelState, model_state_tracker
from services.stream_normalizer import StreamNormalizer, build_provider_payload, estimate_prompt_tokens
from services.tool_loop import MAX_TOOL_ROUNDS, execute_tool_calls_safely, mcp_tools_to_openai_tools, parse_tool_arguments
from config import settings
from services.web_search import web_search_service, should_trigger_web_search
from routers.openai_compat import _resolve_think_params, resolve_provider_for_request

logger = logging.getLogger("kultura.routers.chat")
router = APIRouter(tags=["chat"])


def _extract_text(content: Any) -> str:
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return "\n".join(
            str(p.get("text") or "") for p in content if isinstance(p, dict) and p.get("type") == "text"
        )
    return str(content or "")


@router.post("/api/chat/completions")
async def chat_completions(
    request: ChatCompletionRequest,
    current_user: UserModel = Depends(get_current_user),
):
    """
    Unified Streaming, Cross-Model Context Handoff & Live Web Search Grounding:
    - Automatically loads full chronological message history from PostgreSQL
    - Strips chain-of-thought traces from prior models
    - Normalizes message roles to strictly alternating sequence
    - Optionally searches the web (DuckDuckGo/SearXNG/Tavily/Brave) with 6s timeout and injects grounding sources
    - Optionally executes bounded MCP tool-calling rounds when `use_mcp_tools=true`
    - Normalizes outputs across all providers into standard SSE events (status, sources, thinking, content, tool_call, tool_result, metrics, telemetry, done)
    - Persists provider, model, reasoning, and sources_json per message
    """
    try:
        provider_name, provider, matched_model = await resolve_provider_for_request(
            request.provider,
            request.model,
            enable_thinking=request.enable_thinking,
            reasoning_effort=request.reasoning_effort,
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    auto_resolved_from: Optional[str] = None
    if matched_model is not None:
        resolved_model_id = getattr(matched_model, "name", None) or getattr(matched_model, "id", None)
        if resolved_model_id and resolved_model_id != request.model:
            logger.info(
                f"Auto-resolved requested model '{request.model}' -> '{resolved_model_id}' on {provider_name}"
            )
            auto_resolved_from = request.model
            request.model = resolved_model_id

    orchestrator.touch()

    from services.economics import enforce_api_key_budget
    from services.rag_service import rag_service
    from services.rag_grounding import format_rag_grounding_block, format_rag_sources

    session_id = request.session_id or request.conversation_id
    created_new_session = False
    prev_provider: Optional[str] = None
    prev_model: Optional[str] = None
    user_msg_input = request.messages[-1] if request.messages else None
    user_text = _extract_text(user_msg_input.content) if user_msg_input else ""
    user_message_id: Optional[str] = None
    created_user_msg_id: Optional[str] = None
    raw_query = user_text.strip()
    rag_matches: List[Dict[str, Any]] = []
    rag_sources: List[Dict[str, Any]] = []
    rag_block: Optional[str] = None

    def _serialize_user_attachments() -> Optional[str]:
        if not user_msg_input or not user_msg_input.attachments:
            return None
        att_dicts = [
            {
                "id": a.id,
                "image_id": a.image_id or (a.id if a.type.startswith("image/") else None),
                "name": a.name,
                "size": a.size,
                "type": a.type,
                "image_url": a.image_url,
                "width": a.width,
                "height": a.height,
                "estimated_vision_tokens": a.estimated_vision_tokens,
                "extracted_text": a.extracted_text,
                "data": a.data if (a.data and len(a.data) < 200000 and not a.image_url) else None,
            }
            for a in user_msg_input.attachments
        ]
        return json.dumps(att_dicts)

    async with async_session_factory() as db:
        await enforce_api_key_budget(db, getattr(current_user, "_api_key_id", None))

        # 1. Resolve or create chat session
        if not session_id:
            new_session = SessionModel(
                user_id=current_user.id,
                title=user_text[:40] if user_text else "New Chat",
                provider=provider_name,
                model=request.model,
            )
            db.add(new_session)
            await db.commit()
            await db.refresh(new_session)
            session_id = new_session.id
            created_new_session = True
        else:
            sess = await db.get(SessionModel, session_id)
            if not sess:
                new_session = SessionModel(
                    id=session_id,
                    user_id=current_user.id,
                    title=user_text[:40] if user_text else "New Chat",
                    provider=provider_name,
                    model=request.model,
                )
                db.add(new_session)
                await db.commit()
                created_new_session = True
            else:
                if sess.user_id != current_user.id and current_user.role != "admin":
                    raise HTTPException(status_code=403, detail="Access denied to this session")
                prev_provider = sess.provider
                prev_model = sess.model
                sess.provider = provider_name
                sess.model = request.model
                sess.updated_at = datetime.utcnow()
                await db.commit()

        # 2. Persist incoming user message unless regenerating an edited prompt
        existing_stmt = (
            select(MessageModel)
            .where(MessageModel.session_id == session_id)
            .order_by(MessageModel.created_at)
        )
        existing_history = (await db.execute(existing_stmt)).scalars().all()

        if user_msg_input and user_msg_input.role == "user" and not request.regenerate_from_existing:
            if existing_history and (
                existing_history[-1].role == "user"
                and existing_history[-1].content == user_text
                and existing_history[-1].provider == provider_name
                and existing_history[-1].model == request.model
            ):
                user_message_id = existing_history[-1].id
            else:
                user_message_id = str(uuid.uuid4())
                created_user_msg_id = user_message_id
                user_db_msg = MessageModel(
                    id=user_message_id,
                    session_id=session_id,
                    role="user",
                    content=user_text,
                    attachments_json=_serialize_user_attachments(),
                    provider=provider_name,
                    model=request.model,
                )
                db.add(user_db_msg)
                await db.commit()
        elif existing_history:
            last_user = next((m for m in reversed(existing_history) if m.role == "user"), None)
            if last_user:
                user_message_id = last_user.id

        # 3. Pull canonical chronological conversation history from DB
        stmt = (
            select(MessageModel)
            .where(MessageModel.session_id == session_id)
            .order_by(MessageModel.created_at)
        )
        res = await db.execute(stmt)
        db_history = res.scalars().all()

        if db_history:
            history_msgs: List[Dict[str, Any]] = []
            for m in db_history:
                atts = None
                if m.attachments_json:
                    try:
                        atts = json.loads(m.attachments_json)
                    except Exception:
                        pass
                history_msgs.append({
                    "role": m.role,
                    "content": m.content,
                    "attachments": atts,
                })
        else:
            history_msgs = [
                {"role": m.role, "content": m.content, "attachments": m.attachments}
                for m in request.messages
            ]

        # 4. Pre-Thinking Waterfall Step A & B: KB relevance check + pgvector retrieval
        from core.prompts import should_retrieve_kb, build_thinking_directive

        session_docs = []
        if session_id and not request.attached_file_ids and not request.use_knowledge_base:
            session_docs = await rag_service.list_documents(db, current_user.id, session_id=session_id)

        kb_checked = False
        if raw_query and should_retrieve_kb(
            raw_query,
            kb_enabled=bool(request.use_knowledge_base),
            has_attached_files=bool(request.attached_file_ids),
            has_session_docs=bool(session_docs),
        ):
            kb_checked = True
            if request.attached_file_ids:
                rag_matches = await rag_service.query_documents(
                    db, current_user.id, raw_query, top_k=settings.RAG_TOP_K,
                    document_ids=request.attached_file_ids, min_score=0.25,
                )
            elif request.use_knowledge_base:
                rag_matches = await rag_service.query_documents(
                    db, current_user.id, raw_query, top_k=settings.RAG_TOP_K, min_score=0.42,
                )
            elif session_docs:
                rag_matches = await rag_service.query_documents(
                    db, current_user.id, raw_query, top_k=settings.RAG_TOP_K,
                    session_id=session_id, min_score=0.42,
                )

    model_switched = bool(
        auto_resolved_from
        or (prev_model and prev_model != request.model)
        or (prev_provider and prev_provider != provider_name)
    )

    if rag_matches:
        rag_block = format_rag_grounding_block(rag_matches)
        rag_sources = format_rag_sources(rag_matches)

    web_sources: List[Dict[str, Any]] = []
    web_grounding_block: Optional[str] = None
    search_notice: Optional[str] = None
    search_triggered = False

    # Pre-Thinking Waterfall Step C: Automatic Web Search fallback when KB has 0 relevant matches & Web is ON
    if request.web_search and raw_query and not rag_matches:
        if should_trigger_web_search(raw_query):
            search_triggered = True
            logger.info(f"Running live web search for query: {raw_query[:60]}")
            try:
                web_sources = await web_search_service.search(raw_query, limit=5)
                if web_sources:
                    web_grounding_block = web_search_service.format_grounding_block(web_sources)
                else:
                    search_notice = "Web search returned no results, continuing with local model..."
            except Exception as e:
                logger.warning(f"Web search error fallback: {e}")
                search_notice = "Web search unavailable, continuing with local model..."
        else:
            logger.info(f"Intent router bypassed web search for conversational query: {raw_query[:40]}")

    grounding_parts = [p for p in (rag_block, web_grounding_block) if p]
    grounding_block = "\n\n".join(grounding_parts) if grounding_parts else None
    all_sources = rag_sources + web_sources

    from core.model_capabilities import resolve_model_capabilities

    model_caps = resolve_model_capabilities(
        model_id=request.model,
        provider=provider_name,
        parameter_size=getattr(matched_model, "parameter_size", None) if matched_model else None,
        architecture=getattr(matched_model, "architecture", None) if matched_model else None,
        context_length=getattr(matched_model, "context_length", None) if matched_model else None,
        active_context_length=getattr(matched_model, "active_context_length", None) if matched_model else None,
        supports_vision=getattr(matched_model, "supports_vision", None) if matched_model else None,
        has_chat_template=getattr(matched_model, "has_chat_template", None) if matched_model else None,
        is_base_model=getattr(matched_model, "is_base_model", None) if matched_model else None,
    )
    target_supports_vision = model_caps.supports_vision

    think_level, effective_enable_thinking, effective_think_budget, answer_reserve_tokens = _resolve_think_params(
        request, model_caps
    )
    effective_ctx_max = request.num_ctx or model_caps.default_context_window
    extra_stop = [request.stop] if isinstance(request.stop, str) else request.stop

    effective_tools: Optional[List[Dict[str, Any]]] = request.tools or None
    if not effective_tools and request.use_mcp_tools:
        discovered = await mcp_service.list_tools()
        converted = mcp_tools_to_openai_tools(discovered)
        if converted:
            effective_tools = converted

    source_mode = (
        "kb+web"
        if (rag_matches and web_sources)
        else ("kb" if rag_matches else ("web" if web_sources else "general"))
    )

    thinking_directive = build_thinking_directive(
        kb_enabled=bool(request.use_knowledge_base or session_docs or request.attached_file_ids),
        has_relevant_docs=bool(rag_matches),
        has_web_results=bool(web_sources),
        web_enabled=bool(request.web_search),
        think_level=think_level,
    )

    def _build_ui_payload(
        msgs: List[Any],
        enable_t: bool = effective_enable_thinking,
        t_budget: int = effective_think_budget,
    ) -> Dict[str, Any]:
        return build_provider_payload(
            messages=msgs,
            model=request.model,
            provider=provider_name,
            system_prompt=request.system_prompt,
            grounding_block=grounding_block,
            enable_thinking=enable_t,
            reasoning_budget=t_budget,
            temperature=request.temperature if request.temperature is not None else 0.7,
            repeat_penalty=request.repeat_penalty if request.repeat_penalty is not None else 1.1,
            max_tokens=(t_budget + answer_reserve_tokens) if enable_t else answer_reserve_tokens,
            num_ctx=effective_ctx_max,
            explicit_num_ctx=request.num_ctx,
            target_supports_vision=target_supports_vision,
            has_rag_sources=bool(rag_matches),
            user_id=current_user.id,
            thinking_directive=thinking_directive,
            answer_reserve_tokens=answer_reserve_tokens,
            response_format=request.response_format,
            tools=effective_tools,
            tool_choice=(request.tool_choice or "auto") if effective_tools else None,
            parallel_tool_calls=request.parallel_tool_calls,
            top_p=request.top_p,
            seed=request.seed,
            extra_stop=extra_stop,
        )

    # 5. Build normalized cross-model payload with rolling context safety & reserved answer headroom
    provider_payload = _build_ui_payload(history_msgs)

    normalizer = StreamNormalizer(
        provider=provider_name,
        model=request.model,
        think_budget=effective_think_budget if effective_enable_thinking else 0,
    )
    normalizer.prompt_tokens = estimate_prompt_tokens(provider_payload)

    async def sse_event_stream() -> AsyncGenerator[str, None]:
        nonlocal normalizer, user_message_id, session_id
        assistant_message_id = str(uuid.uuid4())
        trace_error: Optional[str] = None
        preflight_failed = False
        think_capped = False
        slot_lease = None
        current_raw_stream = None
        req_start_time = time.time()
        joule_meter.touch_request_start()
        cum_thinking_tokens = 0
        cum_completion_tokens = 0
        cum_full_thinking: List[str] = []
        cum_full_content: List[str] = []

        try:
            if model_switched:
                yield f"event: status\ndata: {json.dumps({'status': 'generating', 'stage': 'model_switch', 'model_switched_to': request.model, 'from_model': auto_resolved_from or prev_model, 'provider': provider_name, 'auto_resolved': bool(auto_resolved_from), 'message': f'Auto-switched {auto_resolved_from} to {request.model} (chat/instruct variant)' if auto_resolved_from else f'Switched to {request.model}'})}\n\n"

            if search_triggered:
                yield f"event: status\ndata: {json.dumps({'status': 'generating', 'stage': 'searching', 'phase': 'searching_web', 'kb_matches': len(rag_matches), 'web_matches': len(web_sources), 'message': 'Searching the web...'})}\n\n"

            if all_sources:
                yield f"event: sources\ndata: {json.dumps(all_sources)}\n\n"
            elif search_notice:
                yield f"event: status\ndata: {json.dumps({'status': 'generating', 'stage': 'search_fallback', 'message': search_notice})}\n\n"

            from services.inference_router import preflight_check_provider, translate_inference_error

            preflight_err = await preflight_check_provider(
                provider_name, provider, request.model, orchestrator_obj=orchestrator
            )
            if preflight_err:
                trace_status = STATUS_ERROR
                trace_error = preflight_err
                preflight_failed = True
                yield f"event: error\ndata: {json.dumps({'error': preflight_err})}\n\n"
                return

            # Queue / backpressure: ensure only N concurrent inference streams per provider.
            # Waiting clients receive live queue-position status events (e.g. "3rd in queue").
            async for _slot_kind, _slot_payload in acquire_with_updates(
                slot_manager, provider_name, request.model
            ):
                if _slot_kind == "queued":
                    yield f"event: status\ndata: {json.dumps({'status': 'queued', 'phase': 'queued', **_slot_payload})}\n\n"
                elif _slot_kind == "acquired":
                    slot_lease = _slot_payload

            yield f"event: status\ndata: {json.dumps({'status': 'generating', 'phase': 'thinking' if effective_enable_thinking else 'answering', 'kb_checked': kb_checked, 'web_checked': search_triggered, 'kb_matches': len(rag_matches), 'web_matches': len(web_sources), 'source_mode': source_mode, 'think_level': think_level, 'think_budget': effective_think_budget, 'provider': provider_name, 'model': request.model})}\n\n"

            def _build_continuation_payload(partial_thought: str, base_payload: Dict[str, Any]) -> Dict[str, Any]:
                cont_msgs = list(base_payload.get("messages") or [])
                snippet = (partial_thought or "").strip()[-2400:]
                cont_prompt = (
                    "Your reasoning budget is complete. Do NOT output <think> tags. "
                    "Immediately write the complete, clear final answer based on these reasoning notes:\n\n"
                    f"<reasoning_notes>\n{snippet}\n</reasoning_notes>"
                )
                if cont_msgs and cont_msgs[-1].get("role") == "user":
                    last_c = cont_msgs[-1].get("content")
                    if isinstance(last_c, str):
                        cont_msgs[-1] = {**cont_msgs[-1], "content": f"{last_c}\n\n{cont_prompt}"}
                    else:
                        cont_msgs[-1] = {**cont_msgs[-1], "content": [*(last_c or []), {"type": "text", "text": f"\n\n{cont_prompt}"}]}
                else:
                    cont_msgs.append({"role": "user", "content": cont_prompt})

                cont = dict(base_payload)
                cont["messages"] = cont_msgs
                cont["temperature"] = 0.3
                cont["max_tokens"] = answer_reserve_tokens
                cont_opts = dict(cont.get("options") or {})
                cont_opts["temperature"] = 0.3
                cont_opts["num_predict"] = answer_reserve_tokens
                if provider_name in ("llamacpp", "koboldcpp"):
                    cont["chat_template_kwargs"] = {"enable_thinking": False}
                    cont["reasoning_budget"] = 0
                elif provider_name == "ollama":
                    cont["think"] = False
                    cont_opts["think"] = False
                cont["options"] = cont_opts
                return cont

            working_history: List[Any] = list(history_msgs)
            current_payload = provider_payload
            max_rounds = MAX_TOOL_ROUNDS if effective_tools else 0

            for round_idx in range(max_rounds + 1):
                round_norm = normalizer if round_idx == 0 else StreamNormalizer(
                    provider=provider_name,
                    model=request.model,
                    think_budget=effective_think_budget if effective_enable_thinking else 0,
                )
                if round_idx > 0:
                    round_norm.start_time = normalizer.start_time
                    round_norm.first_token_time = normalizer.first_token_time
                    round_norm.ttft_ms = normalizer.ttft_ms
                    round_norm.prompt_tokens = max(normalizer.prompt_tokens, estimate_prompt_tokens(current_payload))

                current_raw_stream = provider.chat_completion_stream(current_payload)
                raw_stream = current_raw_stream
                async for event_type, data_json, metrics in round_norm.normalize_stream(raw_stream):
                    orchestrator.touch()
                    if event_type == "tool_call_delta":
                        continue
                    if event_type == "think_budget_reached":
                        think_capped = True
                        yield f"event: status\ndata: {json.dumps({'status': 'generating', 'phase': 'answering', 'think_capped': True, 'think_tokens': round_norm.thinking_tokens, 'think_budget': effective_think_budget, 'kb_matches': len(rag_matches), 'web_matches': len(web_sources), 'source_mode': source_mode})}\n\n"
                        cont_payload = _build_continuation_payload("".join(round_norm.full_thinking), current_payload)
                        current_raw_stream = provider.chat_completion_stream(cont_payload)
                        cont_stream = current_raw_stream
                        normalizer2 = StreamNormalizer(provider=provider_name, model=request.model, think_budget=0)
                        normalizer2.start_time = round_norm.start_time
                        normalizer2.first_token_time = round_norm.first_token_time
                        normalizer2.ttft_ms = round_norm.ttft_ms
                        normalizer2.full_thinking = list(round_norm.full_thinking)
                        normalizer2.thinking_tokens = round_norm.thinking_tokens
                        normalizer2.thinking_duration_ms = round_norm.thinking_duration_ms
                        normalizer2.prompt_tokens = round_norm.prompt_tokens
                        async for event_type2, data_json2, metrics2 in normalizer2.normalize_stream(cont_stream):
                            orchestrator.touch()
                            if event_type2 in ("retry_needed", "think_budget_reached", "tool_call_delta"):
                                continue
                            yield f"event: {event_type2}\ndata: {data_json2}\n\n"
                        round_norm = normalizer2
                        break
                    if event_type == "retry_needed":
                        retry_payload = dict(current_payload)
                        retry_options = dict(retry_payload.get("options") or {})
                        retry_temp = float(retry_payload.get("temperature", 0.7)) + 0.1
                        retry_payload["temperature"] = min(retry_temp, 1.2)
                        retry_options["temperature"] = retry_payload["temperature"]
                        retry_options["num_predict"] = retry_payload.get("max_tokens", 1024)
                        retry_payload["options"] = retry_options
                        yield f"event: {event_type}\ndata: {data_json}\n\n"
                        current_raw_stream = provider.chat_completion_stream(retry_payload)
                        retry_stream = current_raw_stream
                        normalizer2 = StreamNormalizer(provider=provider_name, model=request.model, think_budget=0)
                        normalizer2.prompt_tokens = estimate_prompt_tokens(retry_payload)
                        async for event_type2, data_json2, metrics2 in normalizer2.normalize_stream(retry_stream):
                            orchestrator.touch()
                            if event_type2 == "tool_call_delta":
                                continue
                            yield f"event: {event_type2}\ndata: {data_json2}\n\n"
                        round_norm = normalizer2
                        break
                    yield f"event: {event_type}\ndata: {data_json}\n\n"

                cum_thinking_tokens += round_norm.thinking_tokens
                cum_completion_tokens += round_norm.completion_tokens
                cum_full_thinking.extend(round_norm.full_thinking)
                cum_full_content.extend(round_norm.full_content)
                normalizer = round_norm

                if not round_norm.tool_calls or round_idx >= max_rounds or not request.use_mcp_tools:
                    break

                yield f"event: status\ndata: {json.dumps({'status': 'generating', 'phase': 'running_tools', 'kb_matches': len(rag_matches), 'web_matches': len(web_sources), 'source_mode': source_mode, 'tool_count': len(round_norm.tool_calls)})}\n\n"
                for tc in round_norm.tool_calls:
                    fn = tc.get("function") or {}
                    yield f"event: tool_call\ndata: {json.dumps({'id': tc.get('id'), 'name': fn.get('name'), 'arguments': parse_tool_arguments(fn.get('arguments'))})}\n\n"

                records, tool_msgs = await execute_tool_calls_safely(round_norm.tool_calls, user_id=current_user.id)
                for rec in records:
                    yield f"event: tool_result\ndata: {json.dumps(rec)}\n\n"

                working_history.append({
                    "role": "assistant",
                    "content": "".join(round_norm.full_content),
                    "tool_calls": round_norm.tool_calls,
                })
                working_history.extend(tool_msgs)
                current_payload = _build_ui_payload(working_history)

            normalizer.thinking_tokens = cum_thinking_tokens
            normalizer.completion_tokens = cum_completion_tokens
            normalizer.full_thinking = cum_full_thinking
            normalizer.full_content = cum_full_content

        except (asyncio.CancelledError, GeneratorExit):
            # Client disconnected / request aborted: propagate cancellation so the
            # upstream httpx stream closes and the inference slot is released.
            raise
        except Exception as e:
            from services.inference_router import translate_inference_error

            friendly_error = translate_inference_error(e, provider_name, provider)
            trace_status = STATUS_ERROR
            trace_error = friendly_error
            logger.error(f"Error in chat completion stream ({provider_name}): {friendly_error}", exc_info=True)
            yield f"event: error\ndata: {json.dumps({'error': friendly_error})}\n\n"

        finally:
            if current_raw_stream is not None and hasattr(current_raw_stream, "aclose"):
                try:
                    await current_raw_stream.aclose()
                except Exception:
                    pass
            if slot_lease is not None:
                await slot_manager.release(slot_lease)
                slot_lease = None
                try:
                    state = model_state_tracker.get_state(provider_name, request.model)
                    if state == ModelState.READY and slot_manager.get_status(provider_name)["active_count"] == 0:
                        model_state_tracker.mark_idle(provider_name, request.model)
                except Exception:
                    pass
            req_end_time = time.time()
            joule_meter.touch_request_end()

            try:
                # Final metrics & telemetry calculation
                final_metrics = normalizer.get_metrics_snapshot()
                p_toks = final_metrics["prompt_tokens"]
                c_toks = final_metrics["completion_tokens"]
                t_toks = final_metrics["thinking_tokens"]
                tot_toks = p_toks + c_toks + t_toks

                final_metrics["think_level"] = think_level
                final_metrics["think_budget"] = effective_think_budget
                final_metrics["think_capped"] = think_capped
                yield f"event: metrics\ndata: {json.dumps(final_metrics)}\n\n"

                telemetry_payload = {
                    "think_level": think_level,
                    "think_tokens": t_toks,
                    "think_budget": effective_think_budget,
                    "think_capped": think_capped,
                    "answer_tokens": c_toks,
                    "ctx_used": tot_toks,
                    "ctx_max": effective_ctx_max,
                    "tok_per_s": final_metrics["tokens_per_sec"],
                    "ttft_ms": final_metrics["ttft_ms"],
                    "kb_matches": len(rag_matches),
                    "web_matches": len(web_sources),
                    "source_mode": source_mode,
                }
                yield f"event: telemetry\ndata: {json.dumps(telemetry_payload)}\n\n"

                # Persist request telemetry trace for Observability Dashboard
                trace_id = f"tr_{uuid.uuid4().hex[:6]}"

                # High-frequency Joule Meter calculation & attribution
                energy_calc = joule_meter.compute_request_energy(
                    start_time=req_start_time,
                    end_time=req_end_time,
                    prompt_tokens=p_toks,
                    completion_tokens=c_toks + t_toks,
                )
                cost = energy_calc["cost"]

                intent = (
                    INTENT_SEARCH_GROUNDED
                    if web_sources
                    else (INTENT_CODE_AGENT if "coder" in request.model.lower() else INTENT_CHAT)
                )
                trace_status = STATUS_ERROR if trace_error else STATUS_OK

                # 6. Persist assistant message, metadata, sources, metrics, trace and usage ledger to DB
                full_ans = "".join(normalizer.full_content)
                full_think = "".join(normalizer.full_thinking) if normalizer.full_thinking else None

                # Never persist empty/failed assistant turns (prevents history corruption on retry)
                persisted_assistant_id: Optional[str] = None
                if not full_ans and not full_think:
                    logger.warning("Skipping persistence of empty assistant turn")
                    if created_user_msg_id or (created_new_session and session_id):
                        async with async_session_factory() as cleanup_db:
                            if created_user_msg_id:
                                await cleanup_db.execute(
                                    delete(MessageModel).where(MessageModel.id == created_user_msg_id)
                                )
                                user_message_id = None
                            if created_new_session and session_id:
                                remaining = (
                                    await cleanup_db.execute(
                                        select(MessageModel.id).where(MessageModel.session_id == session_id).limit(1)
                                    )
                                ).scalar_one_or_none()
                                if remaining is None:
                                    await cleanup_db.execute(
                                        delete(SessionModel).where(SessionModel.id == session_id)
                                    )
                                    session_id = None
                            await cleanup_db.commit()
                else:
                    async with async_session_factory() as persist_db:
                        if full_ans or full_think:
                            persisted_assistant_id = assistant_message_id
                            asst_msg = MessageModel(
                                id=assistant_message_id,
                                session_id=session_id,
                                role="assistant",
                                content=full_ans or "*[No output generated]*",
                                thinking_content=full_think,
                                reasoning=full_think,
                                thinking_duration_ms=normalizer.thinking_duration_ms,
                                provider=provider_name,
                                model=request.model,
                                sources_json=json.dumps(all_sources) if all_sources else None,
                            )
                            persist_db.add(asst_msg)

                            metrics_entry = MessageMetricsModel(
                                message_id=assistant_message_id,
                                provider=provider_name,
                                model=request.model,
                                prompt_tokens=p_toks,
                                thinking_tokens=t_toks,
                                completion_tokens=c_toks,
                                tokens_per_sec=final_metrics["tokens_per_sec"],
                                ttft_ms=final_metrics["ttft_ms"],
                                total_duration_ms=final_metrics["total_duration_ms"],
                            )
                            persist_db.add(metrics_entry)

                        # Save trace record
                        trace_record = RequestTraceModel(
                            id=str(uuid.uuid4()),
                            trace_id=trace_id,
                            user_id=current_user.id,
                            session_id=session_id,
                            provider=provider_name,
                            model=request.model,
                            intent=intent,
                            status=trace_status,
                            error_message=trace_error,
                            latency_ms=final_metrics["total_duration_ms"],
                            ttft_ms=final_metrics["ttft_ms"],
                            prompt_tokens=p_toks,
                            completion_tokens=c_toks,
                            thinking_tokens=t_toks,
                            total_tokens=tot_toks,
                            estimated_cost_usd=cost,
                        )
                        persist_db.add(trace_record)

                        # Save usage ledger entry for Phase 1 accounting
                        api_key_id = getattr(current_user, "_api_key_id", None)
                        ledger_entry = UsageLedgerModel(
                            id=str(uuid.uuid4()),
                            request_id=trace_id,
                            user_id=current_user.id,
                            api_key_id=api_key_id,
                            session_id=session_id,
                            provider=provider_name,
                            model=request.model,
                            prompt_tokens=p_toks,
                            completion_tokens=c_toks + t_toks,
                            total_tokens=tot_toks,
                            duration_ms=final_metrics["total_duration_ms"],
                            energy_j=energy_calc["energy_j"],
                            idle_share_j=energy_calc["idle_share_j"],
                            cost=energy_calc["cost"],
                            tariff_snapshot=energy_calc["tariff_snapshot"],
                            method=energy_calc["method"],
                        )
                        persist_db.add(ledger_entry)

                        if session_id:
                            sess_row = await persist_db.get(SessionModel, session_id)
                            if sess_row:
                                sess_row.updated_at = datetime.utcnow()

                        await persist_db.commit()

                done_payload = {
                    "message_id": persisted_assistant_id,
                    "user_message_id": user_message_id,
                    "session_id": session_id,
                    "trace_id": trace_id,
                    "think_level": think_level,
                    "think_budget": effective_think_budget,
                    "think_capped": think_capped,
                    "kb_matches": len(rag_matches),
                    "web_matches": len(web_sources),
                    "source_mode": source_mode,
                    "energy_j": energy_calc["energy_j"],
                    "idle_share_j": energy_calc["idle_share_j"],
                    "cost": energy_calc["cost"],
                    "currency": energy_calc["currency"],
                    "method": energy_calc["method"],
                    "tariff": energy_calc["tariff_snapshot"],
                    "idle_power_w": energy_calc["idle_power_w"],
                }
                yield f"event: done\ndata: {json.dumps(done_payload)}\n\n"
            except Exception as fe:
                logger.warning(f"Error in sse_event_stream finally block: {fe}")
                yield f"event: done\ndata: {json.dumps({'message_id': None, 'user_message_id': user_message_id, 'session_id': session_id})}\n\n"

    # Initial method estimate based on hardware availability
    current_method = "measured" if joule_meter._has_hardware_sensor() else "estimated"

    return StreamingResponse(
        sse_event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
            "X-Kultura-Method": current_method,
        },
    )
