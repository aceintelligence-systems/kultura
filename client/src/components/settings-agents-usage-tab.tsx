"use client";

import type { UserUsage } from "@/types/auth";
import { CODING_AGENT_CONFIGS } from "@/lib/constants";

interface CodingAgentsTabProps {
  selectedAgentId: string;
  onSelectAgent: (id: string) => void;
  copiedSnippet: boolean;
  onCopySnippet: (snippet: string) => void;
}

export function CodingAgentsTab({
  selectedAgentId,
  onSelectAgent,
  copiedSnippet,
  onCopySnippet,
}: CodingAgentsTabProps) {
  const currentAgent = CODING_AGENT_CONFIGS.find((a) => a.id === selectedAgentId) || CODING_AGENT_CONFIGS[0];

  return (
    <div className="p-6 rounded-xl border bg-[var(--bg-surface)] border-[var(--border-subtle)] space-y-6">
      <div>
        <h2 className="editorial-display text-2xl">Coding Agents &amp; IDE Integration</h2>
        <p className="text-xs text-[var(--text-muted)] mt-1">
          Connect Cursor, Claude Code CLI, Cline, Continue.dev, or Aider to Kultura&apos;s high-speed local inference
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {CODING_AGENT_CONFIGS.map((agent) => {
          const active = selectedAgentId === agent.id;
          return (
            <button
              key={agent.id}
              onClick={() => onSelectAgent(agent.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-full border transition cursor-pointer ${
                active
                  ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] border-[var(--accent-primary)]"
                  : "bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]"
              }`}
            >
              {agent.name}
            </button>
          );
        })}
      </div>

      <div className="p-4 rounded-xl border bg-[var(--bg-canvas)] border-[var(--border-subtle)] space-y-4">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div>
            <h3 className="editorial-eyebrow">{currentAgent.name} Setup</h3>
            <p className="text-xs text-[var(--text-secondary)] mt-1">{currentAgent.description}</p>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-mono text-[var(--text-muted)]">Default Model:</span>
            <span className="text-xs font-mono font-medium px-2.5 py-0.5 rounded bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-primary)]">
              {currentAgent.defaultModel}
            </span>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>Configuration Snippet:</span>
            <button
              onClick={() => onCopySnippet(currentAgent.snippet)}
              className="px-2.5 py-1 text-xs rounded bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-[var(--text-primary)] transition font-mono cursor-pointer"
            >
              {copiedSnippet ? "Copied" : "Copy Configuration"}
            </button>
          </div>
          <pre className="p-4 rounded-lg bg-[var(--bg-shell)] border border-[var(--border-subtle)] text-[var(--text-primary)] font-mono text-xs overflow-x-auto leading-relaxed">
            {currentAgent.snippet}
          </pre>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs pt-2">
          <div className="p-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            <span className="text-[var(--text-muted)] text-[10px] uppercase tracking-wider block mb-1">Base URL</span>
            <span className="font-mono text-[var(--accent-warm)]">{currentAgent.endpoint}</span>
          </div>
          <div className="p-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            <span className="text-[var(--text-muted)] text-[10px] uppercase tracking-wider block mb-1">Auth Header</span>
            <span className="font-mono text-[var(--text-primary)]">Authorization: Bearer &lt;key&gt;</span>
          </div>
          <div className="p-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            <span className="text-[var(--text-muted)] text-[10px] uppercase tracking-wider block mb-1">Protocol</span>
            <span className="font-mono text-[var(--text-primary)]">OpenAI API Compatible</span>
          </div>
        </div>
      </div>
    </div>
  );
}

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
