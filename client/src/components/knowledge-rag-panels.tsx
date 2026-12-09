"use client";

import React from "react";
import { Upload, Trash2, Search, Wrench, Loader2 } from "lucide-react";
import type { RagDocument, RagMatch, McpTool } from "@/lib/api";

interface KnowledgeRagPanelsProps {
  docs: RagDocument[];
  fileRef: React.RefObject<HTMLInputElement | null>;
  uploading: boolean;
  onUpload: (file: File) => void;
  onDelete: (id: string) => void;
  queryText: string;
  onQueryTextChange: (val: string) => void;
  querying: boolean;
  onQuerySubmit: (e: React.FormEvent) => void;
  matches: RagMatch[];
  searchLatencyMs?: number | null;
  mcpTools: McpTool[];
}

function highlightQueryTerms(text: string, query: string): React.ReactNode {
  const words = Array.from(new Set(query.toLowerCase().split(/\s+/).filter((w) => w.length >= 3)));
  if (!words.length) return text;
  const escaped = words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const parts = text.split(new RegExp(`(${escaped.join("|")})`, "gi"));
  return parts.map((part, idx) =>
    words.includes(part.toLowerCase()) ? (
      <mark key={idx} className="bg-[var(--accent-warm)]/20 text-[var(--text-primary)] px-0.5 rounded">
        {part}
      </mark>
    ) : (
      part
    )
  );
}

export function KnowledgeRagPanels({
  docs,
  fileRef,
  uploading,
  onUpload,
  onDelete,
  queryText,
  onQueryTextChange,
  querying,
  onQuerySubmit,
  matches,
  searchLatencyMs,
  mcpTools,
}: KnowledgeRagPanelsProps) {
  return (
    <>
      <div className="p-5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-medium text-[var(--text-primary)]">
            Your Private Documents <span className="font-mono text-[var(--text-muted)]">({docs.length})</span>
          </h2>
          <div>
            <input
              ref={fileRef}
              type="file"
              accept=".txt,.md,.markdown,.csv,.json,.pdf,.docx"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onUpload(f);
                e.target.value = "";
              }}
            />
            <button
              onClick={() => fileRef.current?.click()}
              disabled={uploading}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] hover:opacity-90 text-xs font-medium transition disabled:opacity-50 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              {uploading ? "Queuing..." : "Upload Document"}
            </button>
          </div>
        </div>

        {docs.length === 0 ? (
          <div className="text-xs text-[var(--text-muted)] py-6 text-center border border-dashed border-[var(--border-strong)] rounded-lg">
            No documents indexed yet. Upload `.txt`, `.md`, `.json`, `.csv`, `.pdf`, or `.docx` (up to 25 MB).
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)]">
            {docs.map((doc) => {
              const st = doc.status || "ready";
              const inProgress = st === "queued" || st === "parsing" || st === "chunking" || st === "embedding";
              const isFailed = st === "failed";
              return (
                <div key={doc.id} className="py-3 flex items-center justify-between text-xs gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-medium text-[var(--text-primary)] truncate">{doc.filename}</span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono border ${
                          isFailed
                            ? "bg-red-50 text-red-600 border-red-200"
                            : inProgress
                              ? "bg-amber-50 text-amber-700 border-amber-200"
                              : "bg-emerald-50 text-emerald-700 border-emerald-200"
                        }`}
                      >
                        {inProgress && <Loader2 className="w-2.5 h-2.5 animate-spin" />}
                        {st}
                      </span>
                    </div>
                    <div className="text-[var(--text-muted)] font-mono text-[11px] mt-0.5">
                      {doc.chunk_count} chunks · {doc.char_count.toLocaleString()} chars · parser: {doc.parser_used}
                    </div>
                    {isFailed && doc.error_message && (
                      <div className="text-[11px] text-red-600 mt-1">{doc.error_message}</div>
                    )}
                  </div>
                  <button
                    onClick={() => onDelete(doc.id)}
                    className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-red-500 hover:bg-red-500/10 transition cursor-pointer shrink-0"
                    title="Delete document"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="p-5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-medium text-[var(--text-primary)]">Semantic Retrieval Playground</h2>
          {typeof searchLatencyMs === "number" && (
            <span className="text-[11px] font-mono text-[var(--text-muted)]">{searchLatencyMs} ms</span>
          )}
        </div>
        <form onSubmit={onQuerySubmit} className="flex gap-2">
          <input
            type="text"
            value={queryText}
            onChange={(e) => onQueryTextChange(e.target.value)}
            placeholder="Search across your private documents (hybrid dense + keyword RRF)..."
            className="flex-1 px-3.5 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-strong)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-warm)]"
          />
          <button
            type="submit"
            disabled={querying || !queryText.trim()}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-strong)] hover:border-[var(--text-muted)] text-xs font-medium text-[var(--text-primary)] disabled:opacity-50 cursor-pointer"
          >
            <Search className="w-3.5 h-3.5" />
            {querying ? "Searching..." : "Search"}
          </button>
        </form>

        {matches.length > 0 && (
          <div className="space-y-2.5">
            {matches.map((m) => (
              <div
                key={m.chunk_id}
                className="p-3.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs space-y-1.5"
              >
                <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)] flex-wrap gap-2">
                  <span className="font-mono font-medium text-[var(--accent-warm)]">
                    {m.filename}
                    {m.page_number ? ` · p.${m.page_number}` : ""}
                    {m.section_heading ? ` · ${m.section_heading}` : ""} (chunk #{m.chunk_index})
                  </span>
                  <span className="font-mono">
                    score: {(m.similarity_score ?? m.score).toFixed(3)} · {m.embedding_model}
                  </span>
                </div>
                <p className="text-[var(--text-secondary)] leading-relaxed">
                  {highlightQueryTerms(m.chunk_text || m.content, queryText)}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {mcpTools.length > 0 && (
        <div className="p-5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-3">
          <h2 className="text-sm font-medium flex items-center gap-2 text-[var(--text-primary)]">
            <Wrench className="w-4 h-4 text-[var(--accent-warm)]" />
            Available MCP Tools ({mcpTools.length})
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {mcpTools.map((tool) => (
              <div key={tool.name} className="p-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs">
                <div className="font-mono text-[var(--accent-warm)]">{tool.name}</div>
                {tool.description && <div className="text-[var(--text-muted)] text-[11px] mt-1">{tool.description}</div>}
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
