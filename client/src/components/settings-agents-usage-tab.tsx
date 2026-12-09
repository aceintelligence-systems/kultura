"use client";

import type { UserUsage } from "@/types/auth";
export { CodingAgentsGuide } from "./CodingAgentsGuide";

interface PersonalUsageTabProps {
  usage: UserUsage | null;
  loadingUsage: boolean;
  onRefresh: () => void;
}

export function PersonalUsageTab({ usage, loadingUsage, onRefresh }: PersonalUsageTabProps) {
  return (
    <div className="p-6 rounded-xl border bg-[var(--bg-surface)] border-[var(--border-subtle)] space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="editorial-display text-2xl">Personal Token Consumption &amp; Stats</h2>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            Your total request activity and token consumption across UI and coding agents
          </p>
        </div>
        <button
          onClick={onRefresh}
          disabled={loadingUsage}
          className="px-3 py-1.5 text-xs rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-[var(--text-primary)] hover:border-[var(--text-muted)] transition cursor-pointer"
        >
          {loadingUsage ? "Refreshing..." : "Refresh"}
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
          <span className="editorial-eyebrow block">Daily Tokens (Today)</span>
          <span className="text-2xl font-mono text-emerald-500 mt-2 block">
            {usage?.daily_tokens.toLocaleString() ?? 0}
          </span>
          <span className="text-[11px] text-[var(--text-muted)] mt-1 block">Reset at 00:00 UTC</span>
        </div>

        <div className="p-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
          <span className="editorial-eyebrow block">Monthly Tokens</span>
          <span className="text-2xl font-mono text-[var(--text-primary)] mt-2 block">
            {usage?.monthly_tokens.toLocaleString() ?? 0}
          </span>
          <span className="text-[11px] text-[var(--text-muted)] mt-1 block">Current calendar month</span>
        </div>

        <div className="p-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
          <span className="editorial-eyebrow block">All-time Requests</span>
          <span className="text-2xl font-mono text-[var(--text-primary)] mt-2 block">
            {usage?.total_requests ?? 0}
          </span>
          <span className="text-[11px] text-[var(--text-muted)] mt-1 block">Chat + Agent traces</span>
        </div>

        <div className="p-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
          <span className="editorial-eyebrow block">Active API Keys</span>
          <span className="text-2xl font-mono text-[var(--accent-warm)] mt-2 block">
            {usage?.active_keys_count ?? 0}
          </span>
          <span className="text-[11px] text-[var(--text-muted)] mt-1 block">Connected IDEs &amp; CLI tools</span>
        </div>
      </div>
    </div>
  );
}
