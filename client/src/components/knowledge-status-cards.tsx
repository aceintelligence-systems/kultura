"use client";

import { BookOpen, Mic, Volume2, Wrench, CheckCircle2 } from "lucide-react";
import type { RagSidecarStatus, AudioSidecarStatus, McpSidecarStatus } from "@/lib/api";

export interface CapabilityStatus {
  rag?: RagSidecarStatus;
  audio?: AudioSidecarStatus;
  mcp?: McpSidecarStatus;
}

interface KnowledgeStatusCardsProps {
  status: CapabilityStatus;
  mcpToolsCount: number;
}

export function KnowledgeStatusCards({ status, mcpToolsCount }: KnowledgeStatusCardsProps) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
      <div className="p-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
        <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
          <span className="flex items-center gap-1.5 font-medium">
            <BookOpen className="w-3.5 h-3.5 text-[var(--accent-warm)]" /> RAG Embeddings
          </span>
          {status.rag?.embeddings?.available ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          ) : (
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
              Fallback
            </span>
          )}
        </div>
        <div className="text-xs font-mono text-[var(--text-primary)] mt-2.5">
          {status.rag?.embeddings?.available ? "HF TEI Active" : "Local BoW-128 Active"}
        </div>
      </div>

      <div className="p-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
        <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
          <span className="flex items-center gap-1.5 font-medium">
            <Mic className="w-3.5 h-3.5 text-[var(--text-secondary)]" /> Whisper STT
          </span>
          {status.audio?.stt?.available ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          ) : (
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-muted)]">
              Standby
            </span>
          )}
        </div>
        <div className="text-xs font-mono text-[var(--text-primary)] mt-2.5">
          {status.audio?.stt?.available ? "Ready (:9000)" : "Start --profile voice"}
        </div>
      </div>

      <div className="p-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
        <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
          <span className="flex items-center gap-1.5 font-medium">
            <Volume2 className="w-3.5 h-3.5 text-[var(--text-secondary)]" /> Kokoro TTS
          </span>
          {status.audio?.tts?.available ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          ) : (
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-muted)]">
              Standby
            </span>
          )}
        </div>
        <div className="text-xs font-mono text-[var(--text-primary)] mt-2.5">
          {status.audio?.tts?.available ? "Ready (:8880)" : "Start --profile voice"}
        </div>
      </div>

      <div className="p-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
        <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
          <span className="flex items-center gap-1.5 font-medium">
            <Wrench className="w-3.5 h-3.5 text-[var(--accent-warm)]" /> MCP Gateway
          </span>
          {status.mcp?.available ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          ) : (
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-muted)]">
              Standby
            </span>
          )}
        </div>
        <div className="text-xs font-mono text-[var(--text-primary)] mt-2.5">
          {status.mcp?.available ? `${mcpToolsCount} tools loaded` : "Start --profile mcp"}
        </div>
      </div>
    </div>
  );
}
