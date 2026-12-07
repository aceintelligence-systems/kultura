"use client";

import React, { useState } from "react";
import { useAuth } from "@/context/auth-context";
import { User, Lock, CheckCircle2, AlertCircle, X, Shield, ArrowRight } from "lucide-react";
import { AuthProfileCard } from "./auth-profile-card";

interface AuthModalProps {
  isMandatory?: boolean;
}

export function AuthModal({ isMandatory = false }: AuthModalProps) {
  const { user, isAuthenticated, login, logout, isAuthModalOpen, closeAuthModal } = useAuth();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  if (!isAuthModalOpen && (!isMandatory || isAuthenticated)) return null;

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    if (!identifier.trim() || !password.trim()) {
      setError("Please provide username/email and password.");
      return;
    }

    setLoading(true);
    setError(null);
    setSuccess(null);

    try {
      await login(identifier, password);
      setSuccess("Authenticated successfully!");
      setTimeout(() => {
        closeAuthModal();
      }, 600);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to sign in. Please verify your credentials.";
      setError(msg);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/35">
      <div
        className="relative w-full max-w-md rounded-xl p-6 border transition-colors"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-subtle)",
        }}
      >
        {(!isMandatory || isAuthenticated) && (
          <button
            onClick={closeAuthModal}
            className="absolute top-4 right-4 p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition cursor-pointer"
            aria-label="Close authentication modal"
          >
            <X className="w-4 h-4" />
          </button>
        )}

        {isAuthenticated && user ? (
          <AuthProfileCard user={user} onLogout={logout} onDone={closeAuthModal} />
        ) : (
          <div>
            <div className="mb-6">
              <div className="w-10 h-10 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--accent-warm)] mb-4">
                <Shield className="w-4 h-4" />
              </div>
              <p className="editorial-eyebrow mb-1.5">Private Workspace</p>
              <h3 className="editorial-display text-2xl">Sign in to Kultura</h3>
              <p className="text-xs text-[var(--text-secondary)] mt-1.5 leading-relaxed">
                Enter your UserID or Email and password to access your isolated chat history.
              </p>
            </div>

            {error && (
              <div className="mb-4 p-3 rounded-lg bg-red-500/10 border border-red-500/25 text-red-500 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {success && (
              <div className="mb-4 p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-emerald-500 text-xs flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{success}</span>
              </div>
            )}

            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  UserID or Email
                </label>
                <div className="relative">
                  <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-muted)]" />
                  <input
                    type="text"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="username or email@example.com"
                    className="w-full bg-[var(--bg-canvas)] border border-[var(--border-strong)] focus:border-[var(--accent-warm)] rounded-lg pl-9 pr-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none transition"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-muted)]" />
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="w-full bg-[var(--bg-canvas)] border border-[var(--border-strong)] focus:border-[var(--accent-warm)] rounded-lg pl-9 pr-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none transition"
                    required
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 py-2.5 rounded-lg font-medium text-xs bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] hover:opacity-90 transition mt-2 cursor-pointer disabled:opacity-60"
              >
                {loading ? (
                  "Authenticating..."
                ) : (
                  <>
                    Sign In <ArrowRight className="w-3.5 h-3.5" />
                  </>
                )}
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
