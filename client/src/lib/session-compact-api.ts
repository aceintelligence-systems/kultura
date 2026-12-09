import type { CompactSessionResult, Message } from "@/types/chat";
import { apiFetch, type RawMessageResponse } from "./api";

interface RawCompactResponse {
  session_id: string;
  before_messages: number;
  after_messages: number;
  before_tokens: number;
  after_tokens: number;
  saved_tokens: number;
  method: "llm" | "extractive";
  summary: string;
  messages: RawMessageResponse[];
}

export function mapRawMessage(m: RawMessageResponse): Message {
  return {
    id: m.id,
    role: m.role as "user" | "assistant" | "system",
    content: m.content,
    thinkingContent: m.thinking_content || m.reasoning,
    reasoning: m.reasoning || m.thinking_content,
    thinkingDuration: m.thinking_duration_ms,
    attachments: m.attachments || [],
    sources: m.sources || [],
    tokenCount: m.metrics?.completion_tokens,
    promptTokens: m.metrics?.prompt_tokens,
    tokPerSec: m.metrics?.tokens_per_sec,
    ttftMs: m.metrics?.ttft_ms,
    responseTimeMs: m.metrics?.total_duration_ms,
    model: m.model,
    provider: m.provider,
    createdAt: m.created_at,
  };
}

export async function compactSessionApi(
  sessionId: string,
  options: { provider?: string; model?: string; keepRecent?: number } = {}
): Promise<CompactSessionResult> {
  const res = await apiFetch<RawCompactResponse>(
    `/api/sessions/${encodeURIComponent(sessionId)}/compact`,
    {
      method: "POST",
      body: JSON.stringify({
        provider: options.provider,
        model: options.model,
        keep_recent: options.keepRecent ?? 2,
      }),
    }
  );
  return {
    ...res,
    messages: res.messages.map(mapRawMessage),
  };
}
