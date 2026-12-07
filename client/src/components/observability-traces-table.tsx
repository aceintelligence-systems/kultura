"use client";

import type { RequestTrace } from "@/types/observability";

interface ObservabilityTracesTableProps {
  traces: RequestTrace[];
  selectedIntent: string;
  onChangeIntent: (val: string) => void;
  selectedStatus: string;
  onChangeStatus: (val: string) => void;
  onInspectTrace: (trace: RequestTrace) => void;
}

export function ObservabilityTracesTable({
  traces,
  selectedIntent,
  onChangeIntent,
  selectedStatus,
  onChangeStatus,
  onInspectTrace,
}: ObservabilityTracesTableProps) {
  return (
    <div className="p-5 rounded-xl border bg-[var(--bg-surface)] border-[var(--border-subtle)]">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h2 className="editorial-eyebrow">Recent Request Traces</h2>
          <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
            Live request execution pipeline with token breakdown and duration
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={selectedIntent}
            onChange={(e) => onChangeIntent(e.target.value)}
            className="text-xs px-3 py-1.5 rounded-full border bg-[var(--bg-canvas)] border-[var(--border-strong)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-warm)]"
          >
            <option value="all">All Intents</option>
            <option value="greeting">Greeting / Chit-Chat</option>
            <option value="code">Code &amp; Reasoning</option>
            <option value="factual">Factual Search</option>
            <option value="general">General LLM</option>
          </select>

          <select
            value={selectedStatus}
            onChange={(e) => onChangeStatus(e.target.value)}
            className="text-xs px-3 py-1.5 rounded-full border bg-[var(--bg-canvas)] border-[var(--border-strong)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-warm)]"
          >
            <option value="all">All Statuses</option>
            <option value="ok">OK (Success)</option>
            <option value="error">Error</option>
            <option value="timeout">Timeout</option>
          </select>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="text-[10px] uppercase tracking-[0.08em] font-mono border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-muted)]">
            <tr>
              <th className="py-2.5 px-3">Time</th>
              <th className="py-2.5 px-3">Trace ID</th>
              <th className="py-2.5 px-3">User</th>
              <th className="py-2.5 px-3">Intent</th>
              <th className="py-2.5 px-3">Latency</th>
              <th className="py-2.5 px-3">Tokens</th>
              <th className="py-2.5 px-3">Status</th>
              <th className="py-2.5 px-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-subtle)] font-mono text-[11px]">
            {traces.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-8 text-center text-[var(--text-muted)] font-sans">
                  No request traces found matching filter criteria
                </td>
              </tr>
            ) : (
              traces.map((trace) => {
                const dateStr = new Date(trace.created_at).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                  second: "2-digit",
                });
                return (
                  <tr key={trace.id} className="hover:bg-[var(--bg-elevated)]/40 transition-colors">
                    <td className="py-2.5 px-3 text-[var(--text-muted)]">{dateStr}</td>
                    <td className="py-2.5 px-3 text-[var(--text-primary)]">{trace.trace_id.slice(0, 12)}</td>
                    <td className="py-2.5 px-3 text-[var(--text-secondary)] font-sans">
                      {trace.username || "anonymous"}
                    </td>
                    <td className="py-2.5 px-3">
                      <span className="font-sans px-2 py-0.5 rounded text-[10px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                        {trace.intent}
                      </span>
                    </td>
                    <td className="py-2.5 px-3">
                      <span className={trace.latency_ms > 3000 ? "text-[var(--accent-warm)]" : "text-emerald-500"}>
                        {(trace.latency_ms / 1000).toFixed(2)}s
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-[var(--text-secondary)]">
                      {trace.total_tokens}{" "}
                      <span className="text-[9px] text-[var(--text-muted)]">
                        ({trace.prompt_tokens}/{trace.completion_tokens})
                      </span>
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-sans border ${
                          trace.status === "ok"
                            ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/25"
                            : "bg-red-500/10 text-red-500 border-red-500/25"
                        }`}
                      >
                        {trace.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <button
                        onClick={() => onInspectTrace(trace)}
                        className="px-2.5 py-1 text-[10px] font-sans rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:border-[var(--accent-warm)] text-[var(--accent-warm)] transition cursor-pointer"
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
