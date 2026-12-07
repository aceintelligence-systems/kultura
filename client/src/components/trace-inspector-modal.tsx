"use client";

import type { RequestTrace } from "@/types/observability";

interface TraceInspectorModalProps {
  trace: RequestTrace | null;
  onClose: () => void;
}

export function TraceInspectorModal({ trace, onClose }: TraceInspectorModalProps) {
  if (!trace) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
      <div className="w-full max-w-2xl rounded-xl border p-6 space-y-4 max-h-[90vh] overflow-y-auto bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-primary)]">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
          <div>
            <div className="editorial-eyebrow text-[var(--accent-warm)]">Trace Inspection</div>
            <h3 className="text-base font-medium font-mono mt-0.5">{trace.trace_id}</h3>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            aria-label="Close modal"
          >
            ✕
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="p-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
            <span className="text-[var(--text-muted)] block text-[10px] uppercase tracking-wider mb-1">Model</span>
            <span className="font-mono font-medium">{trace.model}</span>
          </div>
          <div className="p-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
            <span className="text-[var(--text-muted)] block text-[10px] uppercase tracking-wider mb-1">
              Total Latency
            </span>
            <span className="font-mono font-medium text-emerald-500">{(trace.latency_ms / 1000).toFixed(2)}s</span>
          </div>
          <div className="p-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
            <span className="text-[var(--text-muted)] block text-[10px] uppercase tracking-wider mb-1">TTFT</span>
            <span className="font-mono font-medium text-[var(--accent-warm)]">
              {trace.ttft_ms ? `${trace.ttft_ms}ms` : "N/A"}
            </span>
          </div>
          <div className="p-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
            <span className="text-[var(--text-muted)] block text-[10px] uppercase tracking-wider mb-1">
              Total Tokens
            </span>
            <span className="font-mono font-medium">{trace.total_tokens}</span>
          </div>
        </div>

        <div className="space-y-2 text-xs">
          <div className="flex justify-between border-b border-[var(--border-subtle)] py-1.5">
            <span className="text-[var(--text-muted)]">Intent Classification:</span>
            <span className="font-medium">{trace.intent}</span>
          </div>
          <div className="flex justify-between border-b border-[var(--border-subtle)] py-1.5">
            <span className="text-[var(--text-muted)]">Prompt Tokens:</span>
            <span className="font-mono">{trace.prompt_tokens}</span>
          </div>
          <div className="flex justify-between border-b border-[var(--border-subtle)] py-1.5">
            <span className="text-[var(--text-muted)]">Completion Tokens:</span>
            <span className="font-mono">{trace.completion_tokens}</span>
          </div>
          <div className="flex justify-between border-b border-[var(--border-subtle)] py-1.5">
            <span className="text-[var(--text-muted)]">Thinking Tokens:</span>
            <span className="font-mono">{trace.thinking_tokens}</span>
          </div>
          <div className="flex justify-between border-b border-[var(--border-subtle)] py-1.5">
            <span className="text-[var(--text-muted)]">Timestamp:</span>
            <span className="font-mono text-[var(--text-muted)]">{trace.created_at}</span>
          </div>
        </div>

        {trace.meta_info && (
          <div>
            <span className="text-xs text-[var(--text-muted)] block mb-1.5">Payload Metadata:</span>
            <pre className="p-3 rounded-lg bg-[var(--bg-shell)] text-[11px] font-mono text-[var(--text-secondary)] overflow-x-auto max-h-40 border border-[var(--border-subtle)]">
              {JSON.stringify(trace.meta_info, null, 2)}
            </pre>
          </div>
        )}

        <div className="flex justify-end pt-2">
          <button
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-medium rounded-lg bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] hover:opacity-90 transition cursor-pointer"
          >
            Close Trace
          </button>
        </div>
      </div>
    </div>
  );
}
