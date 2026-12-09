"use client";

import { BookOpen, Mic, Volume2, Wrench, CheckCircle2, AlertTriangle } from "lucide-react";
import type { SidecarsHealthResponse } from "@/lib/sidecars-api";

interface KnowledgeStatusCardsProps {
  sidecars: SidecarsHealthResponse | null;
  mcpToolsCount: number;
}

export function KnowledgeStatusCards({ sidecars, mcpToolsCount }: KnowledgeStatusCardsProps) {
  const emb = sidecars?.embeddings;
  const whisper = sidecars?.whisper;
  const kokoro = sidecars?.kokoro;
  const mcp = sidecars?.mcp;

  return (
    <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
      <div className="p-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
        <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
          <span className="flex items-center gap-1.5 font-medium">
            <BookOpen className="w-3.5 h-3.5 text-[var(--accent-warm)]" /> RAG Embeddings
          </span>
          {emb?.available ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          ) : (
            <span className="inline-flex items-center gap-1 text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-700">
              <AlertTriangle className="w-2.5 h-2.5" /> Offline
            </span>
          )}
        </div>
        <div className="text-xs font-mono text-[var(--text-primary)] mt-2.5 truncate">
          {emb?.available ? `${emb.model || "HF TEI"} (${emb.dimension || 384}d)` : "Local BoW-128 Fallback"}
        </div>
        {!emb?.available && emb?.error && (
          <p className="text-[10px] text-[var(--text-muted)] mt-1 truncate" title={emb.error}>
            {emb.error}
          </p>
        )}
      </div>

      <div className="p-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
        <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
          <span className="flex items-center gap-1.5 font-medium">
            <Mic className="w-3.5 h-3.5 text-[var(--text-secondary)]" /> Whisper STT
          </span>
          {whisper?.available ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          ) : (
            <span className="inline-flex items-center gap-1 text-[10px] font-mono px-1.5 py-0.5 rounded bg-neutral-100 border border-[var(--border-subtle)] text-[var(--text-muted)]">
              Offline
            </span>
          )}
        </div>
        <div className="text-xs font-mono text-[var(--text-primary)] mt-2.5 truncate">
          {whisper?.available ? `${whisper.model || "whisper"} · ${whisper.device || "cpu"}` : "Start --profile voice"}
        </div>
        {!whisper?.available && whisper?.error && (
          <p className="text-[10px] text-[var(--text-muted)] mt-1 truncate" title={whisper.error}>
            {whisper.error}
          </p>
        )}
      </div>

      <div className="p-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
        <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
          <span className="flex items-center gap-1.5 font-medium">
            <Volume2 className="w-3.5 h-3.5 text-[var(--text-secondary)]" /> Kokoro TTS
          </span>
          {kokoro?.available ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          ) : (
            <span className="inline-flex items-center gap-1 text-[10px] font-mono px-1.5 py-0.5 rounded bg-neutral-100 border border-[var(--border-subtle)] text-[var(--text-muted)]">
              Offline
            </span>
          )}
        </div>
        <div className="text-xs font-mono text-[var(--text-primary)] mt-2.5 truncate">
          {kokoro?.available ? `Online · ${kokoro.voices_count || 1} voices` : "Start --profile voice"}
        </div>
        {!kokoro?.available && kokoro?.error && (
          <p className="text-[10px] text-[var(--text-muted)] mt-1 truncate" title={kokoro.error}>
            {kokoro.error}
          </p>
        )}
      </div>

      <div className="p-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
        <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
          <span className="flex items-center gap-1.5 font-medium">
            <Wrench className="w-3.5 h-3.5 text-[var(--accent-warm)]" /> MCP Gateway
          </span>
          {mcp?.available ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          ) : (
            <span className="inline-flex items-center gap-1 text-[10px] font-mono px-1.5 py-0.5 rounded bg-neutral-100 border border-[var(--border-subtle)] text-[var(--text-muted)]">
              Offline
            </span>
          )}
        </div>
        <div className="text-xs font-mono text-[var(--text-primary)] mt-2.5 truncate">
          {mcp?.available ? `${mcp.tools_count ?? mcpToolsCount} live tools` : "Start --profile mcp"}
        </div>
        {!mcp?.available && mcp?.error && (
          <p className="text-[10px] text-[var(--text-muted)] mt-1 truncate" title={mcp.error}>
            {mcp.error}
          </p>
        )}
      </div>
    </div>
  );
}
