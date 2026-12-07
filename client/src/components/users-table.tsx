"use client";

import type { User } from "@/types/auth";
import { Trash2, KeyRound, MessageSquare, ShieldCheck } from "lucide-react";

interface UsersTableProps {
  users: User[];
  loading: boolean;
  currentUserId?: string;
  onResetPassword: (u: User) => void;
  onDeleteUser: (u: User) => void;
}

export function UsersTable({
  users,
  loading,
  currentUserId,
  onResetPassword,
  onDeleteUser,
}: UsersTableProps) {
  return (
    <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-muted)] uppercase text-[11px] tracking-[0.1em] font-medium">
              <th className="py-3.5 px-4">User Details</th>
              <th className="py-3.5 px-4">Role</th>
              <th className="py-3.5 px-4">Stored Sessions</th>
              <th className="py-3.5 px-4">Created Date</th>
              <th className="py-3.5 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-subtle)]">
            {loading ? (
              <tr>
                <td colSpan={5} className="py-8 text-center text-[var(--text-muted)]">
                  Loading users...
                </td>
              </tr>
            ) : users.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-8 text-center text-[var(--text-muted)]">
                  No users found matching your search.
                </td>
              </tr>
            ) : (
              users.map((u) => {
                const isCurrent = u.id === currentUserId;
                const isAdminRole = u.role === "admin";
                return (
                  <tr key={u.id} className="hover:bg-[var(--bg-elevated)]/40 transition-colors">
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-3">
                        <div
                          className="w-8 h-8 rounded-full flex items-center justify-center font-mono font-medium text-xs border"
                          style={{
                            backgroundColor: isAdminRole ? "var(--accent-warm)" : "var(--bg-elevated)",
                            borderColor: isAdminRole ? "var(--accent-warm)" : "var(--border-strong)",
                            color: isAdminRole ? "#FFFFFF" : "var(--text-primary)",
                          }}
                        >
                          {u.username.slice(0, 2).toUpperCase()}
                        </div>
                        <div>
                          <div className="font-medium text-[var(--text-primary)] flex items-center gap-2">
                            {u.username}
                            {isCurrent && (
                              <span className="text-[10px] bg-emerald-500/15 text-emerald-500 border border-emerald-500/30 px-1.5 py-0.5 rounded font-mono">
                                You
                              </span>
                            )}
                          </div>
                          <div className="text-[var(--text-muted)] text-[11px]">{u.email}</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`inline-flex items-center gap-1 text-[10px] uppercase tracking-[0.08em] font-medium px-2.5 py-0.5 rounded-full border ${
                          isAdminRole
                            ? "bg-[var(--bg-elevated)] text-[var(--accent-warm)] border-[var(--accent-warm)]"
                            : "bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-strong)]"
                        }`}
                      >
                        {isAdminRole && <ShieldCheck className="w-3 h-3" />}
                        {u.role}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-1.5 text-[var(--text-secondary)]">
                        <MessageSquare className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                        <span className="font-mono font-medium text-[var(--text-primary)]">
                          {u.sessions_count ?? 0}
                        </span>
                        <span className="text-[var(--text-muted)] text-[11px]">isolated chats</span>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-[var(--text-muted)] font-mono text-[11px]">
                      {new Date(u.created_at).toLocaleDateString(undefined, {
                        year: "numeric",
                        month: "short",
                        day: "numeric",
                      })}
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          onClick={() => onResetPassword(u)}
                          title="Reset Password"
                          className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--accent-warm)] hover:bg-[var(--bg-elevated)] transition cursor-pointer"
                        >
                          <KeyRound className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => onDeleteUser(u)}
                          disabled={isCurrent}
                          title={isCurrent ? "Cannot delete yourself" : "Delete User"}
                          className={`p-1.5 rounded-lg transition ${
                            isCurrent
                              ? "opacity-30 cursor-not-allowed text-[var(--text-muted)]"
                              : "text-[var(--text-muted)] hover:text-red-500 hover:bg-[var(--bg-elevated)] cursor-pointer"
                          }`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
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
