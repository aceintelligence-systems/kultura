"use client";

import React from "react";
import { Upload, Trash2, Search, Wrench } from "lucide-react";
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
  mcpTools: McpTool[];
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
              accept=".txt,.md,.markdown,.csv,.json,.pdf,.docx,.py,.ts,.js"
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
              {uploading ? "Indexing..." : "Upload Document"}
            </button>
          </div>
        </div>

        {docs.length === 0 ? (
          <div className="text-xs text-[var(--text-muted)] py-6 text-center border border-dashed border-[var(--border-strong)] rounded-lg">
            No documents indexed yet. Upload `.txt`, `.md`, `.json`, `.csv`, or `.pdf`/`.docx` (with Docling) to search privately.
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)]">
            {docs.map((doc) => (
              <div key={doc.id} className="py-3 flex items-center justify-between text-xs">
                <div>
                  <div className="font-medium text-[var(--text-primary)]">{doc.filename}</div>
                  <div className="text-[var(--text-muted)] font-mono text-[11px] mt-0.5">
                    {doc.chunk_count} chunks · {doc.char_count.toLocaleString()} chars · parser: {doc.parser_used}
                  </div>
                </div>
                <button
                  onClick={() => onDelete(doc.id)}
                  className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-red-500 hover:bg-red-500/10 transition cursor-pointer"
                  title="Delete document"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="p-5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-4">
        <h2 className="text-sm font-medium text-[var(--text-primary)]">Semantic Retrieval Playground</h2>
        <form onSubmit={onQuerySubmit} className="flex gap-2">
          <input
            type="text"
            value={queryText}
            onChange={(e) => onQueryTextChange(e.target.value)}
            placeholder="Ask a question across your indexed documents..."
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
                <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                  <span className="font-mono font-medium text-[var(--accent-warm)]">
                    {m.filename} (chunk #{m.chunk_index})
                  </span>
                  <span className="font-mono">score: {m.score} · {m.embedding_model}</span>
                </div>
                <p className="text-[var(--text-secondary)] leading-relaxed">{m.content}</p>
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
              <div
                key={tool.name}
                className="p-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs"
              >
                <div className="font-mono text-[var(--accent-warm)]">{tool.name}</div>
                {tool.description && (
                  <div className="text-[var(--text-muted)] text-[11px] mt-1">{tool.description}</div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
