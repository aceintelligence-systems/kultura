"use client";

import type { UserObservabilityStat } from "@/types/observability";

interface ObservabilityUsersTabProps {
  userStats: UserObservabilityStat[];
  onToggleUserStatus: (userId: string, currentStatus: boolean) => void;
}

export function ObservabilityUsersTab({ userStats, onToggleUserStatus }: ObservabilityUsersTabProps) {
  return (
    <div className="p-5 rounded-xl border bg-[var(--bg-surface)] border-[var(--border-subtle)]">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="editorial-display text-2xl">User Observability &amp; Consumption Breakdown</h2>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Monitor per-user token consumption, API keys created, and revoke or restore access
          </p>
        </div>
        <span className="text-xs font-mono text-[var(--text-muted)]">{userStats.length} registered users</span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="text-[10px] uppercase tracking-[0.08em] font-mono border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-muted)]">
            <tr>
              <th className="py-2.5 px-3">User</th>
              <th className="py-2.5 px-3">Role</th>
              <th className="py-2.5 px-3">Total Requests</th>
              <th className="py-2.5 px-3">Total Tokens</th>
              <th className="py-2.5 px-3">API Keys</th>
              <th className="py-2.5 px-3">Sessions</th>
              <th className="py-2.5 px-3">Status</th>
              <th className="py-2.5 px-3 text-right">Access Control</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-subtle)]">
            {userStats.map((u) => (
              <tr key={u.user_id} className="hover:bg-[var(--bg-elevated)]/40 transition-colors">
                <td className="py-3 px-3">
                  <div className="font-medium text-[var(--text-primary)]">{u.username}</div>
                  <div className="text-[11px] text-[var(--text-muted)]">{u.email}</div>
                </td>
                <td className="py-3 px-3">
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] uppercase font-mono border ${
                      u.role === "admin"
                        ? "bg-[var(--bg-elevated)] text-[var(--accent-warm)] border-[var(--accent-warm)]"
                        : "bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-subtle)]"
                    }`}
                  >
                    {u.role}
                  </span>
                </td>
                <td className="py-3 px-3 font-mono text-[var(--text-primary)]">{u.requests_count}</td>
                <td className="py-3 px-3 font-mono text-[var(--text-secondary)]">
                  {u.total_tokens.toLocaleString()}
                  <span className="text-[10px] text-[var(--text-muted)] ml-1">
                    ({(u.prompt_tokens / 1000).toFixed(0)}k in / {(u.completion_tokens / 1000).toFixed(0)}k out)
                  </span>
                </td>
                <td className="py-3 px-3 font-mono">
                  <span className="px-2 py-0.5 rounded bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)] text-[10px]">
                    {u.active_keys_count} keys
                  </span>
                </td>
                <td className="py-3 px-3 font-mono text-[var(--text-muted)]">{u.sessions_count}</td>
                <td className="py-3 px-3">
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] border ${
                      u.is_active
                        ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/25"
                        : "bg-red-500/10 text-red-500 border-red-500/25"
                    }`}
                  >
                    {u.is_active ? "Active" : "Revoked"}
                  </span>
                </td>
                <td className="py-3 px-3 text-right">
                  {u.role !== "admin" ? (
                    <button
                      onClick={() => onToggleUserStatus(u.user_id, u.is_active)}
                      className={`px-2.5 py-1 text-xs rounded border transition font-medium cursor-pointer ${
                        u.is_active
                          ? "bg-red-500/10 hover:bg-red-500/15 text-red-500 border-red-500/25"
                          : "bg-emerald-500/10 hover:bg-emerald-500/15 text-emerald-500 border-emerald-500/25"
                      }`}
                    >
                      {u.is_active ? "Revoke Access" : "Activate"}
                    </button>
                  ) : (
                    <span className="text-[10px] text-[var(--text-muted)] font-mono">System Admin</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
