"use client";

import {
  WINDOW_60M,
  WINDOW_24H,
  WINDOW_7D,
  REFRESH_10S,
  REFRESH_30S,
  REFRESH_60S,
  REFRESH_OFF,
} from "@/lib/constants";

interface ObservabilityHeaderProps {
  onBackToChat?: () => void;
  lastRefreshedAt: Date;
  activeTab: "telemetry" | "users";
  onSelectTab: (tab: "telemetry" | "users") => void;
  userCount: number;
  windowRange: string;
  onChangeWindow: (w: string) => void;
  autoRefreshInterval: number;
  onChangeRefresh: (val: number) => void;
  onExportJSON: () => void;
  onExportCSV: () => void;
}

export function ObservabilityHeader({
  onBackToChat,
  lastRefreshedAt,
  activeTab,
  onSelectTab,
  userCount,
  windowRange,
  onChangeWindow,
  autoRefreshInterval,
  onChangeRefresh,
  onExportJSON,
  onExportCSV,
}: ObservabilityHeaderProps) {
  return (
    <header className="px-6 py-4 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] flex flex-wrap items-center justify-between gap-4 sticky top-0 z-20">
      <div className="flex items-center gap-3.5">
        {onBackToChat && (
          <button
            onClick={onBackToChat}
            className="px-2.5 py-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] text-xs flex items-center gap-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition cursor-pointer"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
            </svg>
            Chat
          </button>
        )}
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="editorial-eyebrow">Kultura Telemetry</span>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-500 border border-emerald-500/25">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              Live · {lastRefreshedAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
            </span>
          </div>
          <h1 className="editorial-display text-2xl mt-0.5">Observability</h1>
          <p className="text-xs text-[var(--text-muted)]">
            Real-time p95 latency, throughput, token analytics, &amp; service health
          </p>
        </div>
      </div>

      <div className="flex items-center flex-wrap gap-2.5">
        <div className="flex rounded-full p-0.5 border bg-[var(--bg-surface)] border-[var(--border-subtle)]">
          <button
            onClick={() => onSelectTab("telemetry")}
            className={`px-3 py-1 text-xs font-medium rounded-full transition cursor-pointer ${
              activeTab === "telemetry"
                ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            }`}
          >
            Overview &amp; Traces
          </button>
          <button
            onClick={() => onSelectTab("users")}
            className={`px-3 py-1 text-xs font-medium rounded-full transition cursor-pointer ${
              activeTab === "users"
                ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            }`}
          >
            Per-User Analytics ({userCount})
          </button>
        </div>

        <div className="flex rounded-full p-0.5 border bg-[var(--bg-surface)] border-[var(--border-subtle)]">
          {[
            { label: "60m", value: WINDOW_60M },
            { label: "24h", value: WINDOW_24H },
            { label: "7d", value: WINDOW_7D },
          ].map((w) => (
            <button
              key={w.value}
              onClick={() => onChangeWindow(w.value)}
              className={`px-2.5 py-1 text-xs font-mono rounded-full transition cursor-pointer ${
                windowRange === w.value
                  ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              {w.label}
            </button>
          ))}
        </div>

        <select
          value={autoRefreshInterval}
          onChange={(e) => onChangeRefresh(Number(e.target.value))}
          className="text-xs px-3 py-1.5 rounded-full border bg-[var(--bg-surface)] border-[var(--border-strong)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-warm)]"
        >
          <option value={REFRESH_10S}>Auto: 10s</option>
          <option value={REFRESH_30S}>Auto: 30s</option>
          <option value={REFRESH_60S}>Auto: 60s</option>
          <option value={REFRESH_OFF}>Auto: Off</option>
        </select>

        <button
          onClick={onExportJSON}
          title="Export full metrics as JSON"
          className="px-3 py-1.5 text-xs font-mono font-medium rounded-full border bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] border-[var(--border-strong)] text-[var(--text-primary)] transition cursor-pointer"
        >
          JSON
        </button>
        <button
          onClick={onExportCSV}
          title="Export request traces as CSV"
          className="px-3 py-1.5 text-xs font-mono font-medium rounded-full border bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] border-[var(--border-strong)] text-[var(--text-primary)] transition cursor-pointer"
        >
          CSV
        </button>
      </div>
    </header>
  );
}
