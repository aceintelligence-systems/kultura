export type Role = "user" | "assistant" | "system";

export interface FileAttachment {
  id: string;
  name: string;
  size: number;
  type: string;
  data?: string; // base64 string or data URL
  imageId?: string;
  imageUrl?: string;
  width?: number;
  height?: number;
  estimatedVisionTokens?: number;
  extractedText?: string;
  fileId?: string;
  status?: "uploading" | "ready" | "failed";
  chunkCount?: number;
  errorMessage?: string;
}

export interface WebSource {
  index: number;
  type?: "web" | "document";
  title: string;
  url: string;
  domain: string;
  snippet: string;
}

export interface ThinkingStep {
  id: string;
  text: string;
}

export interface MessageMetrics {
  provider?: string;
  model?: string;
  prompt_tokens?: number;
  thinking_tokens?: number;
  completion_tokens?: number;
  total_tokens?: number;
  tokens_per_sec?: number;
  ttft_ms?: number;
  total_duration_ms?: number;
}

export interface ToolCallRecord {
  id: string;
  name: string;
  arguments?: Record<string, unknown>;
  result?: unknown;
  error?: string | null;
  status?: "running" | "done" | "error";
}

export interface Message {
  id: string;
  role: Role;
  content: string;
  thinkingContent?: string;
  reasoning?: string;
  sources?: WebSource[];
  toolCalls?: ToolCallRecord[];
  attachments?: FileAttachment[];
  thinkingSteps?: ThinkingStep[];
  thinkingDuration?: number;
  isThinking?: boolean;
  isStreaming?: boolean;
  isSearching?: boolean;
  searchNotice?: string;
  responseTimeMs?: number;
  tokenCount?: number;
  promptTokens?: number;
  tokPerSec?: number;
  ttftMs?: number;
  thinkingTokens?: number;
  thinkLevel?: string;
  thinkBudget?: number;
  thinkCapped?: boolean;
  kbMatches?: number;
  webMatches?: number;
  kbChecked?: boolean;
  webChecked?: boolean;
  sourceMode?: "kb" | "web" | "kb+web" | "general";
  outputTokens?: number;
  energyJ?: number;
  idleShareJ?: number;
  cost?: number;
  currency?: string;
  energyMethod?: "measured" | "estimated";
  tariff?: number;
  idlePowerW?: number;
  model?: string;
  provider?: string;
  routingNotice?: string;
  createdAt?: string;
}

export interface ChatSession {
  id: string;
  title: string;
  preview: string;
  timestamp: Date;
  messages: Message[];
  provider?: string;
  model?: string;
}

export interface ChatInferenceSettings {
  system_prompt?: string | null;
  enable_thinking: boolean;
  think_level?: "fast" | "low" | "medium" | "high" | null;
  reasoning_budget?: number | null;
  temperature: number;
  repeat_penalty: number;
  max_tokens: number;
  num_ctx?: number | null;
  web_search?: boolean;
  use_knowledge_base?: boolean;
  use_mcp_tools?: boolean;
}

export interface CompactSessionResult {
  session_id: string;
  before_messages: number;
  after_messages: number;
  before_tokens: number;
  after_tokens: number;
  saved_tokens: number;
  method: "llm" | "extractive";
  summary: string;
  messages: Message[];
}
