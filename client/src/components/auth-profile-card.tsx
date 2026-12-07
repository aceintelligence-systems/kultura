"use client";

import React from "react";
import { CheckCircle2, LogOut } from "lucide-react";

interface AuthProfileUser {
  id: string;
  username: string;
  email: string;
  role: string;
  sessions_count?: number;
}

interface AuthProfileCardProps {
  user: AuthProfileUser;
  onLogout: () => Promise<void>;
  onDone: () => void;
}

export function AuthProfileCard({ user, onLogout, onDone }: AuthProfileCardProps) {
  const isAdmin = user.role === "admin";

  return (
    <div>
      <p className="editorial-eyebrow mb-3">Active Session</p>
      <div className="flex items-center gap-3.5 mb-5">
        <div
          className="w-11 h-11 rounded-full flex items-center justify-center font-mono text-sm font-medium border"
          style={{
            backgroundColor: isAdmin ? "var(--accent-warm)" : "var(--bg-elevated)",
            borderColor: isAdmin ? "var(--accent-warm)" : "var(--border-strong)",
            color: isAdmin ? "#FFFFFF" : "var(--text-primary)",
          }}
        >
          {user.username.slice(0, 2).toUpperCase()}
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="editorial-display text-2xl truncate">{user.username}</h3>
            <span
              className="text-[10px] uppercase tracking-[0.1em] font-medium px-2 py-0.5 rounded-full border"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: isAdmin ? "var(--accent-warm)" : "var(--border-strong)",
                color: isAdmin ? "var(--accent-warm)" : "var(--text-secondary)",
              }}
            >
              {user.role}
            </span>
          </div>
          <p className="text-xs text-[var(--text-muted)] truncate mt-0.5">{user.email}</p>
        </div>
      </div>

      <div className="bg-[var(--bg-elevated)] p-3.5 rounded-lg border border-[var(--border-subtle)] mb-6 space-y-2 text-xs">
        <div className="flex justify-between items-center">
          <span className="text-[var(--text-muted)]">User ID</span>
          <span className="font-mono text-[var(--text-primary)]">{user.id.slice(0, 8)}…</span>
        </div>
        <div className="flex justify-between items-center">
          <span className="text-[var(--text-muted)]">Stored Sessions</span>
          <span className="font-mono font-medium text-[var(--text-primary)]">
            {user.sessions_count ?? 0}
          </span>
        </div>
        <div className="flex justify-between items-center">
          <span className="text-[var(--text-muted)]">Account Status</span>
          <span className="text-emerald-500 flex items-center gap-1 font-medium">
            <CheckCircle2 className="w-3.5 h-3.5" /> Active
          </span>
        </div>
      </div>

      <div className="border-t border-[var(--border-subtle)] pt-4 flex gap-2.5">
        <button
          onClick={async () => {
            await onLogout();
          }}
          className="flex-1 flex items-center justify-center gap-2 py-2 px-3 rounded-lg bg-[var(--bg-elevated)] hover:bg-red-500/10 text-red-500 text-xs font-medium border border-[var(--border-strong)] hover:border-red-500/30 transition cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" /> Sign Out
        </button>
        <button
          onClick={onDone}
          className="flex-1 py-2 px-3 rounded-lg bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] hover:opacity-90 text-xs font-medium transition cursor-pointer"
        >
          Done
        </button>
      </div>
    </div>
  );
}
