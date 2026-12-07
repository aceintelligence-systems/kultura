"use client";

import React from "react";
import type { CreateUserPayload } from "@/types/auth";
import { UserPlus, CheckCircle2, AlertCircle, X, Lock, Mail, User as UserIcon, Eye, EyeOff } from "lucide-react";

interface CreateUserModalProps {
  isOpen: boolean;
  onClose: () => void;
  formData: CreateUserPayload;
  onChangeForm: (next: CreateUserPayload) => void;
  showPassword: boolean;
  onTogglePassword: () => void;
  formError: string | null;
  formSuccess: string | null;
  isSubmitting: boolean;
  onSubmit: (e: React.FormEvent) => void;
}

export function CreateUserModal({
  isOpen,
  onClose,
  formData,
  onChangeForm,
  showPassword,
  onTogglePassword,
  formError,
  formSuccess,
  isSubmitting,
  onSubmit,
}: CreateUserModalProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/35">
      <div className="relative w-full max-w-md rounded-xl p-6 bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition cursor-pointer"
          aria-label="Close modal"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="mb-5">
          <div className="w-10 h-10 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--accent-warm)] mb-3">
            <UserPlus className="w-4 h-4" />
          </div>
          <p className="editorial-eyebrow mb-1">Account Provisioning</p>
          <h3 className="editorial-display text-2xl">Create New User</h3>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            Configure UserID and credentials. Passwords are encrypted with bcrypt (12 rounds) and access tokens are signed via JWT.
          </p>
        </div>

        {formError && (
          <div className="mb-4 p-3 rounded-lg bg-red-500/10 border border-red-500/25 text-red-500 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{formError}</span>
          </div>
        )}

        {formSuccess && (
          <div className="mb-4 p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-emerald-500 text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{formSuccess}</span>
          </div>
        )}

        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              UserID / Username <span className="text-[var(--accent-warm)]">*</span>
            </label>
            <div className="relative">
              <UserIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-muted)]" />
              <input
                type="text"
                value={formData.username}
                onChange={(e) => onChangeForm({ ...formData, username: e.target.value })}
                placeholder="e.g. dev_sarah or john_doe"
                className="w-full bg-[var(--bg-canvas)] border border-[var(--border-strong)] focus:border-[var(--accent-warm)] rounded-lg pl-9 pr-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none transition"
                required
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Email Address <span className="text-[var(--text-muted)] font-normal">(optional)</span>
            </label>
            <div className="relative">
              <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-muted)]" />
              <input
                type="email"
                value={formData.email}
                onChange={(e) => onChangeForm({ ...formData, email: e.target.value })}
                placeholder="user@kultura.ai"
                className="w-full bg-[var(--bg-canvas)] border border-[var(--border-strong)] focus:border-[var(--accent-warm)] rounded-lg pl-9 pr-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none transition"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Password <span className="text-[var(--accent-warm)]">*</span>
            </label>
            <div className="relative">
              <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-muted)]" />
              <input
                type={showPassword ? "text" : "password"}
                value={formData.password}
                onChange={(e) => onChangeForm({ ...formData, password: e.target.value })}
                placeholder="••••••••••••"
                className="w-full bg-[var(--bg-canvas)] border border-[var(--border-strong)] focus:border-[var(--accent-warm)] rounded-lg pl-9 pr-10 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none transition"
                required
              />
              <button
                type="button"
                onClick={onTogglePassword}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">Account Role</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onChangeForm({ ...formData, role: "user" })}
                className={`py-2 px-3 rounded-lg border text-xs font-medium transition cursor-pointer ${
                  formData.role === "user"
                    ? "bg-[var(--bg-elevated)] border-[var(--accent-warm)] text-[var(--accent-warm)]"
                    : "bg-[var(--bg-canvas)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                }`}
              >
                Standard User
              </button>
              <button
                type="button"
                onClick={() => onChangeForm({ ...formData, role: "admin" })}
                className={`py-2 px-3 rounded-lg border text-xs font-medium transition cursor-pointer ${
                  formData.role === "admin"
                    ? "bg-[var(--bg-elevated)] border-[var(--accent-warm)] text-[var(--accent-warm)]"
                    : "bg-[var(--bg-canvas)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                }`}
              >
                Administrator
              </button>
            </div>
          </div>

          <div className="pt-2 flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-strong)] hover:border-[var(--text-muted)] text-[var(--text-secondary)] text-xs font-medium transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="flex-1 py-2 rounded-lg font-medium text-xs bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] hover:opacity-90 transition disabled:opacity-60 cursor-pointer"
            >
              {isSubmitting ? "Creating..." : "Save User"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
