import type { McpTool, RagDocument, RagMatch } from "./api";
import { apiFetch } from "./api";

export interface SidecarHealthItem {
  status: "online" | "offline";
  available: boolean;
  endpoint?: string | null;
  error?: string | null;
}

export interface SidecarsHealthResponse {
  embeddings: SidecarHealthItem & {
    model?: string | null;
    dimension?: number | null;
    fallback_active?: boolean;
  };
  whisper: SidecarHealthItem & {
    device?: string | null;
    model?: string | null;
  };
  kokoro: SidecarHealthItem & {
    default_voice?: string;
    voices_count?: number;
  };
  mcp: SidecarHealthItem & {
    tools_count?: number;
    tools?: McpTool[];
    offline_mode?: boolean;
  };
}

export interface RagSearchResponse {
  query: string;
  latency_ms: number;
  matches: RagMatch[];
}

export interface CodingAgentIntegration {
  id: string;
  name: string;
  description: string;
  protocol: string;
  endpoint: string;
  auth_header: string;
  default_model: string;
  config_format: "json" | "toml" | "env";
  config_snippet: string;
  agent_setup_prompt: string;
}

export interface CodingAgentsManifest {
  base_url: string;
  default_model: string;
  available_models: string[];
  agents: CodingAgentIntegration[];
}

export async function fetchSidecarsHealthApi(): Promise<SidecarsHealthResponse> {
  return await apiFetch<SidecarsHealthResponse>("/api/sidecars/health");
}

export async function fetchRagDocStatusApi(docId: string): Promise<RagDocument> {
  return await apiFetch<RagDocument>(`/api/rag/documents/${encodeURIComponent(docId)}/status`);
}

export async function searchRagApi(query: string, topK: number = 4, minScore: number = 0.08): Promise<RagSearchResponse> {
  return await apiFetch<RagSearchResponse>("/api/rag/search", {
    method: "POST",
    body: JSON.stringify({ query, top_k: topK, min_score: minScore }),
  });
}

export async function fetchCodingAgentsManifestApi(apiKeyPreview?: string): Promise<CodingAgentsManifest> {
  const qs = apiKeyPreview ? `?api_key_preview=${encodeURIComponent(apiKeyPreview)}` : "";
  return await apiFetch<CodingAgentsManifest>(`/api/integrations/coding-agents${qs}`);
}
