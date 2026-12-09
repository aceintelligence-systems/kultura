"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, KeyRound, Terminal } from "lucide-react";
import { useAuth } from "@/context/auth-context";
import { PixelMBare } from "@/components/brand-logo";

export function LoginForm() {
  const router = useRouter();
  const { login } = useAuth();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [acceptedPolicy, setAcceptedPolicy] = useState(true);
  const [showCliHelp, setShowCliHelp] = useState(false);
  const [showInviteNote, setShowInviteNote] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!identifier.trim() || !password.trim()) {
      setError("Please enter your username or email and password.");
      return;
    }
    if (!acceptedPolicy) {
      setError("Please confirm workspace session terms to continue.");
      return;
    }

    setLoading(true);
    setError(null);
    setSuccess(null);

    try {
      await login(identifier, password);
      setSuccess("Signed in! Entering workspace...");
      router.replace("/");
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : "Authentication failed. Please check your credentials.";
      setError(msg);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-col justify-center bg-white py-8">
      <div className="w-full max-w-[340px] mx-auto flex flex-col justify-center px-6">
        <div className="flex flex-col items-center text-center mb-7">
          <div className="mb-4 flex h-[44px] w-[44px] items-center justify-center">
            <PixelMBare width={44} />
          </div>
          <h1 className="editorial-display text-[28px] leading-tight text-[#18181B]">
            Log into Kultura Console
          </h1>
          <p className="mt-1.5 text-xs text-[#666666]">
            Sign in with your self-hosted workspace credentials
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCliHelp((prev) => !prev)}
          className="h-11 w-full rounded-full bg-[#F3F3F2] hover:bg-[#EAEAE8] text-sm font-medium text-[#18181B] flex items-center justify-center gap-2.5 transition-colors cursor-pointer"
        >
          <Terminal className="h-4 w-4 text-[#666666]" />
          <span>Local Admin CLI Access</span>
        </button>

        {showCliHelp && (
          <div className="mt-2.5 rounded-2xl bg-[#F3F3F2] p-3 text-[11px] text-[#666666] leading-relaxed">
            Retrieve or set your admin password via CLI:
            <code className="tabular-mono mt-1.5 block rounded-lg bg-white px-2.5 py-1.5 text-[10px] text-[#18181B] overflow-x-auto">
              docker compose exec gateway python scripts/admin_cli.py set-password
            </code>
          </div>
        )}

        <div className="my-5 flex items-center gap-3">
          <span className="h-px flex-1 bg-[#EAEAE8]" />
          <span className="text-xs uppercase tracking-wider text-neutral-400">OR</span>
          <span className="h-px flex-1 bg-[#EAEAE8]" />
        </div>

        {error && (
          <div className="mb-4 flex items-center gap-2 rounded-2xl bg-red-500/10 px-4 py-2.5 text-xs text-red-600">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {success && (
          <div className="mb-4 flex items-center gap-2 rounded-2xl bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-700">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{success}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label htmlFor="kultura-identifier" className="sr-only">
              UserID or Email
            </label>
            <input
              id="kultura-identifier"
              type="text"
              autoComplete="username"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="Username or email@example.com"
              className="h-11 w-full rounded-full bg-[#F3F3F2] hover:bg-[#EAEAE8] focus:bg-white px-4 text-sm text-[#18181B] placeholder:text-[#666666] outline-none focus:ring-2 focus:ring-neutral-900/15 transition"
              required
            />
          </div>

          <div>
            <label htmlFor="kultura-password" className="sr-only">
              Password
            </label>
            <input
              id="kultura-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password"
              className="h-11 w-full rounded-full bg-[#F3F3F2] hover:bg-[#EAEAE8] focus:bg-white px-4 text-sm text-[#18181B] placeholder:text-[#666666] outline-none focus:ring-2 focus:ring-neutral-900/15 transition"
              required
            />
          </div>

          <label className="flex items-start gap-2.5 pt-1 text-xs text-[#666666] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={acceptedPolicy}
              onChange={(e) => setAcceptedPolicy(e.target.checked)}
              className="mt-0.5 h-3.5 w-3.5 rounded accent-[#242424] cursor-pointer"
            />
            <span>I acknowledge local RBAC & telemetry policies for this workspace.</span>
          </label>

          <button
            type="submit"
            disabled={loading}
            className="h-11 w-full rounded-full bg-[#242424] text-white text-sm font-medium hover:bg-[#111111] transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 mt-2"
          >
            {loading ? (
              "Signing in..."
            ) : (
              <>
                <KeyRound className="h-4 w-4" />
                <span>Sign in to Console</span>
              </>
            )}
          </button>
        </form>

        <div className="mt-6 text-center space-y-2.5">
          <button
            type="button"
            onClick={() => setShowInviteNote((prev) => !prev)}
            className="text-xs text-[#666666] hover:text-[#18181B] transition-colors cursor-pointer"
          >
            Need workspace access? <span className="underline underline-offset-2">Request an invite</span>
          </button>

          {showInviteNote && (
            <p className="rounded-xl bg-[#F3F3F2] px-3 py-2 text-[11px] leading-relaxed text-[#666666]">
              Kultura accounts are provisioned privately by your workspace administrator under Users &amp; Access or via{" "}
              <span className="tabular-mono text-[#18181B]">admin_cli.py</span>.
            </p>
          )}

          <div>
            <Link
              href="/"
              className="inline-block text-xs text-[#666666] hover:text-[#18181B] transition-colors"
            >
              &larr; Back to Kultura Overview
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
