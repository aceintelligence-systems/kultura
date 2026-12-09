import type { ChatInferenceSettings, Message } from "@/types/chat";
import type { ModelInfo } from "@/types/provider";

export interface ContextWindowSummary {
  usedTokens: number;
  historyTokens: number;
  systemTokens: number;
  outputReserve: number;
  activeLimit: number;
  nativeLimit: number | null;
  percentUsed: number;
  remainingTokens: number;
  isFixedSlotEngine: boolean;
  isMeasured: boolean;
  architecture: string | null;
  parameterSize: string | null;
}

export function estimateTokens(text?: string | null): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 3.8));
}

export function stripThinkingTags(text: string): string {
  if (!text) return "";
  return text
    .replace(/<think>(?:[\s\S]*?<\/think>|[\s\S]*$)/g, "")
    .replace(/<\/?think>/g, "")
    .trim();
}

export function formatTokenCount(count: number): string {
  if (count >= 10000) return `${Math.round(count / 1000)}k`;
  if (count >= 1000) return `${(count / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  return `${count}`;
}

export function getDefaultRuntimeLimit(
  provider: string | undefined,
  modelInfo: ModelInfo | undefined,
  settings?: ChatInferenceSettings
): number {
  const isFixedSlotEngine = provider === "llamacpp" || provider === "koboldcpp";
  if (isFixedSlotEngine && modelInfo?.active_context_length) {
    return modelInfo.active_context_length;
  }

  const baseLimit = settings?.num_ctx
    ? settings.num_ctx
    : settings?.enable_thinking
      ? 8192
      : 4096;

  if (modelInfo?.context_length && modelInfo.context_length > 0) {
    return Math.min(baseLimit, modelInfo.context_length);
  }
  return baseLimit;
}

export function calculateContextWindow({
  messages,
  provider,
  modelInfo,
  settings,
  draftText = "",
}: {
  messages: Message[];
  provider?: string;
  modelInfo?: ModelInfo;
  settings?: ChatInferenceSettings;
  draftText?: string;
}): ContextWindowSummary {
  const activeLimit = Math.max(512, getDefaultRuntimeLimit(provider, modelInfo, settings));
  const nativeLimit = modelInfo?.context_length ?? null;
  const isFixedSlotEngine = provider === "llamacpp" || provider === "koboldcpp";

  const systemTokens =
    estimateTokens(settings?.system_prompt) + (settings?.enable_thinking ? 140 : 0);

  let historyTokens = 0;
  let isMeasured = false;
  const lastMsg = messages[messages.length - 1];

  if (lastMsg?.role === "assistant" && (lastMsg.promptTokens ?? 0) > 0) {
    historyTokens =
      (lastMsg.promptTokens ?? 0) +
      (lastMsg.tokenCount ?? estimateTokens(stripThinkingTags(lastMsg.content)));
    isMeasured = true;
  } else {
    for (const msg of messages) {
      const clean = msg.role === "assistant" ? stripThinkingTags(msg.content) : msg.content;
      historyTokens += estimateTokens(clean) + 6;
    }
  }

  const draftTokens = estimateTokens(draftText);
  const usedTokens = historyTokens + (isMeasured ? 0 : systemTokens) + draftTokens;
  const outputReserve = settings?.max_tokens ?? 2048;
  const percentUsed = Math.min(100, Math.round((usedTokens / activeLimit) * 100));

  return {
    usedTokens,
    historyTokens,
    systemTokens,
    outputReserve,
    activeLimit,
    nativeLimit,
    percentUsed,
    remainingTokens: Math.max(0, activeLimit - usedTokens),
    isFixedSlotEngine,
    isMeasured,
    architecture: modelInfo?.architecture ?? null,
    parameterSize: modelInfo?.parameter_size ?? null,
  };
}
