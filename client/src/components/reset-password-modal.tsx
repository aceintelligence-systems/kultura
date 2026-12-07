"use client";

import React from "react";
import type { User } from "@/types/auth";
import { KeyRound, X } from "lucide-react";

interface ResetPasswordModalProps {
  user: User | null;
  newPassword: string;
  onChangePassword: (val: string) => void;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export function ResetPasswordModal({
  user,
  newPassword,
  onChangePassword,
  onClose,
  onSubmit,
}: ResetPasswordModalProps) {
  if (!user) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60">
      <div className="relative w-full max-w-sm rounded-xl p-6 bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <h3 className="editorial-display text-2xl flex items-center gap-2 mb-1">
          <KeyRound className="w-4 h-4 text-[var(--accent-warm)]" /> Reset Password
        </h3>
        <p className="text-xs text-[var(--text-secondary)] mb-4">
          Enter a new password for user <span className="font-mono font-medium text-[var(--text-primary)]">{user.username}</span>.
        </p>

        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">New Password</label>
            <input
              type="password"
              value={newPassword}
              onChange={(e) => onChangePassword(e.target.value)}
              placeholder="New password"
              className="w-full bg-[var(--bg-canvas)] border border-[var(--border-strong)] focus:border-[var(--accent-warm)] rounded-lg px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none transition"
              required
            />
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-[var(--text-secondary)] text-xs font-medium transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="flex-1 py-2 rounded-lg font-medium text-xs bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] hover:opacity-90 transition cursor-pointer"
            >
              Save Password
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
