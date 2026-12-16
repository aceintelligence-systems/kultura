"use client";

import type { ObservabilityOverview } from "@/types/observability";
import { SLO_LATENCY_SECONDS } from "@/lib/constants";

function Sparkline({ data, strokeColor }: { data: number[]; strokeColor: string }) {
  if (!data || data.length < 2) return null;
  const min = Math.min(...data);
  const max = Math.max(...data) || 1;
  const range = max - min || 1;
  const width = 80;
  const height = 24;

  const points = data
    .map((val, idx) => {
      const x = (idx / (data.length - 1)) * width;
      const y = height - ((val - min) / range) * (height - 6) - 3;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <svg className="w-20 h-6 overflow-visible" viewBox={`0 0 ${width} ${height}`}>
      <polyline
        fill="none"
        stroke={strokeColor}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points}
      />
    </svg>
  );
}

export function ObservabilityKpiGrid({ overview }: { overview: ObservabilityOverview | null }) {
  const summary = overview?.summary;
  const requestsPositive = (summary?.requests_change_pct ?? 0) >= 0;
  const sloPassed = (summary?.p95_latency_s ?? 0) < SLO_LATENCY_SECONDS;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3.5">
      <div className="p-4 rounded-xl border bg-[var(--bg-surface)] border-[var(--border-subtle)] flex flex-col justify-between">
        <div className="flex items-center justify-between text-xs mb-1">
          <span className="text-[var(--text-muted)]">Requests</span>
          <span
            className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
              requestsPositive ? "text-emerald-500 bg-emerald-500/10" : "text-amber-500 bg-amber-500/10"
            }`}
          >
            {requestsPositive ? "+" : ""}
            {summary?.requests_change_pct ?? 0}%
          </span>
        </div>
        <div className="text-2xl font-mono text-[var(--text-primary)] tracking-tight my-1">
          {summary?.requests ?? 0}
        </div>
        <div className="flex items-center justify-between pt-1">
          <span className="text-[10px] text-[var(--text-muted)]">vs prev hour</span>
          <Sparkline data={overview?.sparklines?.requests || [0, 0]} strokeColor="#10b981" />
        </div>
      </div>

      <div className="p-4 rounded-xl border bg-[var(--bg-surface)] border-[var(--border-subtle)] flex flex-col justify-between">
        <div className="flex items-center justify-between text-xs mb-1">
          <span className="text-[var(--text-muted)]">Request rate</span>
          <span className="text-[10px] text-[var(--text-muted)] font-mono">peak {summary?.peak_rate ?? 0}</span>
        </div>
        <div className="text-2xl font-mono text-[var(--text-primary)] tracking-tight my-1">
          {summary?.request_rate ?? 0}
          <span className="text-xs text-[var(--text-muted)] font-normal ml-1">req/s</span>
        </div>
        <div className="flex items-center justify-between pt-1">
          <span className="text-[10px] text-[var(--text-muted)]">avg rate</span>
          <Sparkline data={overview?.sparklines?.rate || [0, 0]} strokeColor="var(--text-secondary)" />
        </div>
      </div>

      <div className="p-4 rounded-xl border bg-[var(--bg-surface)] border-[var(--border-subtle)] flex flex-col justify-between">
        <div className="flex items-center justify-between text-xs mb-1">
          <span className="text-[var(--text-muted)]">p95 Latency</span>
          <span
            className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
              sloPassed ? "text-emerald-500 bg-emerald-500/10" : "text-amber-500 bg-amber-500/10"
            }`}
          >
            {sloPassed ? "SLO Pass" : "Near SLO"}
          </span>
        </div>
        <div className="text-2xl font-mono text-[var(--text-primary)] tracking-tight my-1">
          {summary?.p95_latency_s ?? 0}
          <span className="text-xs text-[var(--text-muted)] font-normal ml-1">s</span>
        </div>
        <div className="flex items-center justify-between pt-1">
          <span className="text-[10px] text-[var(--text-muted)]">Target &lt; 3.0s</span>
          <Sparkline data={overview?.sparklines?.p95 || [0, 0]} strokeColor="var(--accent-warm)" />
        </div>
      </div>

      <div className="p-4 rounded-xl border bg-[var(--bg-surface)] border-[var(--border-subtle)] flex flex-col justify-between">
        <div className="flex items-center justify-between text-xs mb-1">
          <span className="text-[var(--text-muted)]">Error rate</span>
          <span className="text-[10px] font-mono text-[var(--text-muted)]">{summary?.failed_requests ?? 0} failed</span>
        </div>
        <div className="text-2xl font-mono text-[var(--text-primary)] tracking-tight my-1">
          {summary?.error_rate_pct ?? 0}
          <span className="text-xs text-[var(--text-muted)] font-normal ml-1">%</span>
        </div>
        <div className="flex items-center justify-between pt-1">
          <span className="text-[10px] text-[var(--text-muted)]">
            {(summary?.failed_requests ?? 0) === 0 ? "no failures" : "failed requests"}
          </span>
          <Sparkline
            data={overview?.sparklines?.errors || [0, 0]}
            strokeColor={(summary?.failed_requests ?? 0) > 0 ? "var(--accent-warm)" : "#10b981"}
          />
        </div>
      </div>

      <div className="p-4 rounded-xl border bg-[var(--bg-surface)] border-[var(--border-subtle)] flex flex-col justify-between">
        <div className="flex items-center justify-between text-xs mb-1">
          <span className="text-[var(--text-muted)]">Total Tokens</span>
          <span className="text-[10px] font-mono text-[var(--accent-warm)]">local</span>
        </div>
        <div className="text-2xl font-mono text-[var(--text-primary)] tracking-tight my-1">
          {((summary?.total_tokens ?? 0) / 1000).toFixed(1)}
          <span className="text-xs text-[var(--text-muted)] font-normal ml-1">k</span>
        </div>
        <div className="text-[10px] font-mono text-[var(--text-muted)] pt-1 flex justify-between">
          <span>In: {((summary?.input_tokens ?? 0) / 1000).toFixed(1)}k</span>
          <span>Out: {((summary?.output_tokens ?? 0) / 1000).toFixed(1)}k</span>
        </div>
      </div>

      <div className="p-4 rounded-xl border bg-[var(--bg-surface)] border-[var(--border-subtle)] flex flex-col justify-between">
        <div className="flex items-center justify-between text-xs mb-1">
          <span className="text-[var(--text-muted)]">LLM Spend</span>
          <span className="text-[10px] font-mono text-emerald-500">$ Saved</span>
        </div>
        <div className="text-2xl font-mono text-emerald-500 tracking-tight my-1">
          ${(summary?.llm_spend_usd ?? 0).toFixed(2)}
        </div>
        <div className="text-[10px] text-[var(--text-muted)] pt-1">Cloud API equivalent saved</div>
      </div>
    </div>
  );
}
