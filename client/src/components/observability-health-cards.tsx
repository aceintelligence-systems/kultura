"use client";

import type { ObservabilityOverview } from "@/types/observability";

export function ObservabilityHealthCards({ overview }: { overview: ObservabilityOverview | null }) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      <div className="lg:col-span-2 p-5 rounded-xl border bg-[var(--bg-surface)] border-[var(--border-subtle)]">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h2 className="editorial-eyebrow">Service Health &amp; Microservice SLOs</h2>
            <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
              Gateway, backend, local inference, and database status
            </p>
          </div>
          <span className="text-xs text-[var(--text-muted)] font-mono">5 Services</span>
        </div>
        <div className="divide-y divide-[var(--border-subtle)]">
          {overview?.service_health?.map((svc, i) => (
            <div key={i} className="py-2.5 flex items-center justify-between text-xs">
              <div className="flex items-center gap-2.5">
                <span
                  className={`w-2 h-2 rounded-full ${
                    svc.badge === "emerald"
                      ? "bg-emerald-500"
                      : svc.badge === "red"
                        ? "bg-red-500"
                        : "bg-amber-500"
                  }`}
                />
                <span className="font-medium text-[var(--text-primary)]">{svc.name}</span>
              </div>
              <div className="flex items-center gap-4 font-mono text-[11px]">
                <span className="text-[var(--text-muted)]">p95: {svc.p95_ms}ms</span>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-sans border ${
                    svc.badge === "emerald"
                      ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/25"
                      : svc.badge === "red"
                        ? "bg-red-500/10 text-red-500 border-red-500/25"
                        : "bg-amber-500/10 text-amber-500 border-amber-500/25"
                  }`}
                >
                  {svc.status}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="p-5 rounded-xl border bg-[var(--bg-surface)] border-[var(--border-subtle)] flex flex-col justify-between">
        <div>
          <h2 className="editorial-eyebrow mb-1">Retrieval Quality</h2>
          <p className="text-[11px] text-[var(--text-muted)] mb-4">
            Web grounding &amp; context precision metrics
          </p>
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs border-b border-[var(--border-subtle)] pb-2">
              <span className="text-[var(--text-secondary)]">No-result rate</span>
              <span className="font-mono font-medium text-emerald-500">
                {overview?.retrieval_quality?.no_result_rate_pct ?? 0}%
              </span>
            </div>
            <div className="flex items-center justify-between text-xs border-b border-[var(--border-subtle)] pb-2">
              <span className="text-[var(--text-secondary)]">Top-k retrieval limit</span>
              <span className="font-mono font-medium text-[var(--text-primary)]">
                {overview?.retrieval_quality?.top_k ?? 0} chunks
              </span>
            </div>
            <div className="flex items-center justify-between text-xs border-b border-[var(--border-subtle)] pb-2">
              <span className="text-[var(--text-secondary)]">p95 search latency</span>
              <span className="font-mono font-medium text-[var(--text-primary)]">
                {overview?.retrieval_quality?.p95_retrieval_ms ?? 0}ms
              </span>
            </div>
          </div>
        </div>
        <div className="pt-4 text-[11px] text-[var(--text-muted)]">
          <p>Grounding context sanitizer decodes HTML entities and syncs citations to stream output.</p>
        </div>
      </div>
    </div>
  );
}
