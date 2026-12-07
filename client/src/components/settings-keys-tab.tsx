"use client";

import React from "react";
import type { ApiKey } from "@/types/auth";

interface SettingsKeysTabProps {
  apiKeys: ApiKey[];
  newKeyName: string;
  onChangeNewKeyName: (value: string) => void;
  newKeyBudget: string;
  onChangeNewKeyBudget: (value: string) => void;
  createdRawKey: string | null;
  onDismissCreatedKey: () => void;
  creatingKey: boolean;
  copiedKey: boolean;
  onCopyKey: (key: string) => void;
  onCreateKey: (e: React.FormEvent) => void;
  onRevokeKey: (keyId: string) => void;
}

export function SettingsKeysTab({
  apiKeys,
  newKeyName,
  onChangeNewKeyName,
  newKeyBudget,
  onChangeNewKeyBudget,
  createdRawKey,
  onDismissCreatedKey,
  creatingKey,
  copiedKey,
  onCopyKey,
  onCreateKey,
  onRevokeKey,
}: SettingsKeysTabProps) {
  return (
    <div className="space-y-6">
      <div className="p-6 rounded-xl border bg-[var(--bg-surface)] border-[var(--border-subtle)] space-y-4">
        <div>
          <h2 className="editorial-display text-2xl">Create Developer API Key</h2>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            API keys authenticate your coding agents (Cursor, Claude Code CLI, Cline) against Kultura&apos;s local endpoint
          </p>
        </div>

        {createdRawKey && (
          <div className="p-4 rounded-lg bg-[var(--bg-elevated)] border border-[var(--accent-warm)] space-y-2.5">
            <div className="text-xs font-medium text-[var(--accent-warm)]">
              Copy your key now. You will not be able to view it again.
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={createdRawKey}
                className="flex-1 font-mono text-xs px-3 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-strong)] text-[var(--text-primary)] select-all"
              />
              <button
                onClick={() => onCopyKey(createdRawKey)}
                className="px-3 py-2 text-xs font-medium rounded-lg bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] hover:opacity-90 transition cursor-pointer"
              >
                {copiedKey ? "Copied!" : "Copy Key"}
              </button>
              <button
                onClick={onDismissCreatedKey}
                className="px-3 py-2 text-xs rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        )}

        <form onSubmit={onCreateKey} className="flex flex-wrap items-center gap-3 max-w-2xl">
          <input
            type="text"
            value={newKeyName}
            onChange={(e) => onChangeNewKeyName(e.target.value)}
            placeholder="Key name (e.g. Cursor MacBook, Claude Code CLI)"
            required
            className="flex-1 min-w-[220px] text-xs px-3 py-2 rounded-lg border bg-[var(--bg-canvas)] border-[var(--border-strong)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-warm)]"
          />
          <input
            type="number"
            step="0.01"
            min="0"
            value={newKeyBudget}
            onChange={(e) => onChangeNewKeyBudget(e.target.value)}
            placeholder="Monthly cap USD (optional)"
            aria-label="Monthly budget limit in USD"
            className="w-44 text-xs px-3 py-2 rounded-lg border bg-[var(--bg-canvas)] border-[var(--border-strong)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] font-mono focus:outline-none focus:border-[var(--accent-warm)]"
          />
          <button
            type="submit"
            disabled={creatingKey}
            className="px-4 py-2 rounded-lg bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] hover:opacity-90 text-xs font-medium transition disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            {creatingKey ? "Creating..." : "Generate Key"}
          </button>
        </form>
      </div>

      <div className="p-6 rounded-xl border bg-[var(--bg-surface)] border-[var(--border-subtle)] space-y-4">
        <h3 className="editorial-eyebrow">Your Active API Keys</h3>
        <div className="divide-y divide-[var(--border-subtle)]">
          {apiKeys.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)] py-4">
              No API keys created yet. Generate one above to use with coding tools.
            </p>
          ) : (
            apiKeys.map((key) => {
              const spend = key.current_month_spend_usd ?? 0;
              const budget = key.monthly_budget_usd;
              const overBudget = budget !== null && budget !== undefined && budget > 0 && spend >= budget;
              return (
                <div key={key.id} className="py-3.5 flex items-center justify-between gap-4 text-xs">
                  <div>
                    <div className="font-medium text-[var(--text-primary)] flex flex-wrap items-center gap-2">
                      <span>{key.name}</span>
                      <span className="font-mono text-[11px] text-[var(--text-muted)] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] px-2 py-0.5 rounded">
                        {key.key_prefix}...
                      </span>
                      {budget !== null && budget !== undefined && budget > 0 && (
                        <span
                          className={`font-mono text-[10px] px-2 py-0.5 rounded border ${
                            overBudget
                              ? "bg-red-500/10 text-red-500 border-red-500/30"
                              : "bg-emerald-500/10 text-emerald-500 border-emerald-500/30"
                          }`}
                        >
                          ${spend.toFixed(4)} / ${budget.toFixed(2)} mo
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)] font-mono mt-1">
                      Created {new Date(key.created_at).toLocaleDateString()} • Last used:{" "}
                      {key.last_used_at ? new Date(key.last_used_at).toLocaleDateString() : "Never"}
                      {(!budget || budget <= 0) && spend > 0 ? ` • Month spend: $${spend.toFixed(4)}` : ""}
                    </div>
                  </div>
                  <button
                    onClick={() => onRevokeKey(key.id)}
                    className="px-2.5 py-1 text-xs text-red-500 hover:bg-red-500/10 border border-red-500/25 rounded-md transition cursor-pointer"
                  >
                    Revoke
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
