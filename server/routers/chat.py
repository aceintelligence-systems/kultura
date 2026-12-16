import json
import logging
import time
import uuid
from typing import AsyncGenerator, List, Dict, Any, Optional
from fastapi import APIRouter, HTTPException, Depends
from fastapi.responses import StreamingResponse
from sqlalchemy import select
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
from services.orchestrator import orchestrator
from services.providers import get_provider
from services.stream_normalizer import StreamNormalizer, build_provider_payload, estimate_prompt_tokens
from config import settings
from services.web_search import web_search_service, should_trigger_web_search

logger = logging.getLogger("kultura.routers.chat")
router = APIRouter(tags=["chat"])


@router.post("/api/chat/completions")
@router.post("/v1/chat/completions")
async def chat_completions(
    request: ChatCompletionRequest,
    db: AsyncSession = Depends(get_db),
    current_user: UserModel = Depends(get_current_user),
):
    """
    Unified Streaming, Cross-Model Context Handoff & Live Web Search Grounding:
    - Automatically loads full chronological message history from PostgreSQL
    - Strips chain-of-thought traces from prior models
    - Normalizes message roles to strictly alternating sequence
    - Optionally searches the web (DuckDuckGo/SearXNG/Tavily/Brave) with 6s timeout and injects grounding sources
    - Normalizes outputs across all providers into standard SSE events (status, sources, thinking, content, metrics, done)
    - Persists provider, model, reasoning, and sources_json per message
    """
    from services.economics import enforce_api_key_budget
    await enforce_api_key_budget(db, getattr(current_user, "_api_key_id", None))

    try:
        provider = get_provider(request.provider)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    orchestrator.touch()

    # 1. Resolve or create chat session
    session_id = request.session_id or request.conversation_id
    prev_provider: Optional[str] = None
    prev_model: Optional[str] = None
    if not session_id:
        new_session = SessionModel(
            user_id=current_user.id,
            title=request.messages[-1].content[:40] if request.messages else "New Chat",
            provider=request.provider,
            model=request.model,
        )
        db.add(new_session)
        await db.commit()
        await db.refresh(new_session)
        session_id = new_session.id
    else:
        sess = await db.get(SessionModel, session_id)
        if not sess:
            new_session = SessionModel(
                id=session_id,
                user_id=current_user.id,
                title=request.messages[-1].content[:40] if request.messages else "New Chat",
                provider=request.provider,
                model=request.model,
            )
            db.add(new_session)
            await db.commit()
        else:
            if sess.user_id != current_user.id and current_user.role != "admin":
                raise HTTPException(status_code=403, detail="Access denied to this session")
            prev_provider = sess.provider
            prev_model = sess.model
            sess.provider = request.provider
            sess.model = request.model
            await db.commit()

    model_switched = bool(
        (prev_model and prev_model != request.model)
        or (prev_provider and prev_provider != request.provider)
    )

    # 2. Persist incoming user message unless regenerating an edited prompt
    existing_stmt = (
        select(MessageModel)
        .where(MessageModel.session_id == session_id)
        .order_by(MessageModel.created_at)
    )
    existing_history = (await db.execute(existing_stmt)).scalars().all()
    user_msg_input = request.messages[-1] if request.messages else None
    if user_msg_input and user_msg_input.role == "user" and not request.regenerate_from_existing:
        # Idempotency: skip if the last message in this session is already the same user turn
        if existing_history:
            last_msg = existing_history[-1]
            if (
                last_msg.role == "user"
                and last_msg.content == user_msg_input.content
                and last_msg.provider == request.provider
                and last_msg.model == request.model
            ):
                # Duplicate user turn — skip persist, reuse existing session
                pass
            else:
                att_json = None
                if user_msg_input.attachments:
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
                    att_json = json.dumps(att_dicts)

                user_db_msg = MessageModel(
                    session_id=session_id,
                    role="user",
                    content=user_msg_input.content,
                    attachments_json=att_json,
                    provider=request.provider,
                    model=request.model,
                )
                db.add(user_db_msg)
                await db.commit()
        else:
            att_json = None
            if user_msg_input.attachments:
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
                att_json = json.dumps(att_dicts)

            user_db_msg = MessageModel(
                session_id=session_id,
                role="user",
                content=user_msg_input.content,
                attachments_json=att_json,
                provider=request.provider,
                model=request.model,
            )
            db.add(user_db_msg)
            await db.commit()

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

    # 4. Knowledge Base / Session Document RAG Retrieval & Optional Web Search Grounding
    from services.rag_service import rag_service
    from services.rag_grounding import format_rag_grounding_block, format_rag_sources

    rag_matches: List[Dict[str, Any]] = []
    rag_sources: List[Dict[str, Any]] = []
    rag_block: Optional[str] = None
    raw_query = (user_msg_input.content.strip() if user_msg_input and user_msg_input.content else "")

    if raw_query:
        if request.attached_file_ids:
            rag_matches = await rag_service.query_documents(
                db, current_user.id, raw_query, top_k=settings.RAG_TOP_K, document_ids=request.attached_file_ids
            )
        elif request.use_knowledge_base:
            rag_matches = await rag_service.query_documents(db, current_user.id, raw_query, top_k=settings.RAG_TOP_K)
        elif session_id:
            session_docs = await rag_service.list_documents(db, current_user.id, session_id=session_id)
            if session_docs:
                rag_matches = await rag_service.query_documents(
                    db, current_user.id, raw_query, top_k=settings.RAG_TOP_K, session_id=session_id
                )

    if rag_matches:
        rag_block = format_rag_grounding_block(rag_matches)
        rag_sources = format_rag_sources(rag_matches)

    web_sources: List[Dict[str, Any]] = []
    web_grounding_block: Optional[str] = None
    search_notice: Optional[str] = None
    search_triggered = False

    effective_reasoning_budget = request.reasoning_budget if request.enable_thinking else 0
    if request.web_search and raw_query:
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

    target_supports_vision = True
    try:
        target_models = await provider.list_models()
        matched_model = next((m for m in target_models if m.name == request.model or m.id == request.model), None)
        if matched_model is not None:
            target_supports_vision = bool(matched_model.supports_vision)
    except Exception:
        pass

    # 5. Build normalized cross-model payload with rolling context safety
    provider_payload = build_provider_payload(
        messages=history_msgs,
        model=request.model,
        provider=request.provider,
        system_prompt=request.system_prompt,
        grounding_block=grounding_block,
        enable_thinking=request.enable_thinking,
        reasoning_budget=effective_reasoning_budget,
        temperature=request.temperature if request.temperature is not None else 0.7,
        repeat_penalty=request.repeat_penalty if request.repeat_penalty is not None else 1.1,
        max_tokens=request.max_tokens if request.max_tokens is not None else (4096 if request.enable_thinking else 1024),
        num_ctx=8192 if request.enable_thinking else 4096,
        explicit_num_ctx=request.num_ctx,
        target_supports_vision=target_supports_vision,
        has_rag_sources=bool(rag_matches),
        user_id=current_user.id,
    )

    normalizer = StreamNormalizer(provider=request.provider, model=request.model)
    normalizer.prompt_tokens = estimate_prompt_tokens(provider_payload)

    async def sse_event_stream() -> AsyncGenerator[str, None]:
        nonlocal normalizer
        assistant_message_id = str(uuid.uuid4())
        trace_error: Optional[str] = None
        req_start_time = time.time()
        joule_meter.touch_request_start()

        try:
            if model_switched:
                yield f"event: status\ndata: {json.dumps({'status': 'generating', 'stage': 'model_switch', 'model_switched_to': request.model, 'from_model': prev_model})}\n\n"

            if search_triggered:
                yield f"event: status\ndata: {json.dumps({'status': 'generating', 'stage': 'searching', 'message': 'Searching the web...'})}\n\n"

            if all_sources:
                yield f"event: sources\ndata: {json.dumps(all_sources)}\n\n"
            elif search_notice:
                yield f"event: status\ndata: {json.dumps({'status': 'generating', 'stage': 'search_fallback', 'message': search_notice})}\n\n"

            from services.inference_router import preflight_check_provider, translate_inference_error

            preflight_err = await preflight_check_provider(
                request.provider, provider, request.model, orchestrator_obj=orchestrator
            )
            if preflight_err:
                trace_status = STATUS_ERROR
                trace_error = preflight_err
                yield f"event: error\ndata: {json.dumps({'error': preflight_err})}\n\n"
                return

            yield f"event: status\ndata: {json.dumps({'status': 'generating', 'provider': request.provider, 'model': request.model})}\n\n"

            raw_stream = provider.chat_completion_stream(provider_payload)
            async for event_type, data_json, metrics in normalizer.normalize_stream(raw_stream):
                orchestrator.touch()
                if event_type == "retry_needed":
                    # Bug #2: Empty response — retry once with temperature bumped by +0.1
                    retry_payload = dict(provider_payload)
                    retry_options = dict(retry_payload.get("options") or {})
                    retry_temp = float(retry_payload.get("temperature", 0.7)) + 0.1
                    retry_payload["temperature"] = min(retry_temp, 1.2)
                    retry_options["temperature"] = retry_payload["temperature"]
                    retry_options["num_predict"] = retry_payload.get("max_tokens", 1024)
                    retry_payload["options"] = retry_options
                    yield f"event: {event_type}\ndata: {data_json}\n\n"
                    # Second attempt with hotter temperature
                    retry_stream = provider.chat_completion_stream(retry_payload)
                    normalizer2 = StreamNormalizer(provider=request.provider, model=request.model)
                    normalizer2.prompt_tokens = estimate_prompt_tokens(retry_payload)
                    async for event_type2, data_json2, metrics2 in normalizer2.normalize_stream(retry_stream):
                        orchestrator.touch()
                        yield f"event: {event_type2}\ndata: {data_json2}\n\n"
                    # Use the retry normalizer's metrics for final persistence
                    final_metrics = normalizer2.get_metrics_snapshot()
                    normalizer = normalizer2
                    break
                yield f"event: {event_type}\ndata: {data_json}\n\n"

        except Exception as e:
            from services.inference_router import translate_inference_error

            friendly_error = translate_inference_error(e, request.provider, provider)
            trace_status = STATUS_ERROR
            trace_error = friendly_error
            logger.error(f"Error in chat completion stream ({request.provider}): {friendly_error}", exc_info=True)
            yield f"event: error\ndata: {json.dumps({'error': friendly_error})}\n\n"

        finally:
            req_end_time = time.time()
            joule_meter.touch_request_end()

            try:
                # Final metrics calculation
                final_metrics = normalizer.get_metrics_snapshot()
                yield f"event: metrics\ndata: {json.dumps(final_metrics)}\n\n"

                # Persist request telemetry trace for Observability Dashboard
                trace_id = f"tr_{uuid.uuid4().hex[:6]}"
                p_toks = final_metrics["prompt_tokens"]
                c_toks = final_metrics["completion_tokens"]
                t_toks = final_metrics["thinking_tokens"]
                tot_toks = p_toks + c_toks + t_toks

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
                if not full_ans and not full_think:
                    logger.warning("Skipping persistence of empty assistant turn")
                else:
                    async with async_session_factory() as persist_db:
                        if full_ans or full_think:
                            asst_msg = MessageModel(
                                id=assistant_message_id,
                                session_id=session_id,
                                role="assistant",
                                content=full_ans or "*[No output generated]*",
                                thinking_content=full_think,
                                reasoning=full_think,
                                thinking_duration_ms=normalizer.thinking_duration_ms,
                                provider=request.provider,
                                model=request.model,
                                sources_json=json.dumps(all_sources) if all_sources else None,
                            )
                            persist_db.add(asst_msg)

                            metrics_entry = MessageMetricsModel(
                                message_id=assistant_message_id,
                                provider=request.provider,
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
                            provider=request.provider,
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
                            provider=request.provider,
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

                        await persist_db.commit()

                done_payload = {
                    "message_id": assistant_message_id,
                    "session_id": session_id,
                    "trace_id": trace_id,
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
                yield f"event: done\ndata: {json.dumps({'message_id': assistant_message_id, 'session_id': session_id})}\n\n"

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
