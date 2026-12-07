"use client";

import { useState } from "react";
import { Copy, Check, Terminal, Lock } from "lucide-react";
import { DEPLOY_COMMANDS } from "@/lib/marketing-data";

export function MarketingHero() {
  const [mode, setMode] = useState<"compose" | "standalone">("compose");
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(DEPLOY_COMMANDS[mode]).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  return (
    <section
      className="border-b pt-20 pb-24"
      style={{ borderColor: "var(--border-subtle)" }}
    >
      <div className="mx-auto max-w-4xl px-6 text-center">
        <div
          className="inline-flex items-center gap-2 rounded-full border px-3.5 py-1 mb-7"
          style={{
            backgroundColor: "var(--bg-subtle)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <span
            className="h-1.5 w-1.5 rounded-full"
            style={{ backgroundColor: "var(--accent-warm)" }}
          />
          <span className="editorial-eyebrow !text-[11px]">
            Self-Hosted AI Infrastructure · /v1 · 5 Local Engines
          </span>
        </div>

        <h1 className="editorial-display text-4xl sm:text-6xl">
          Your Private AI Gateway.
          <span className="block mt-1.5" style={{ color: "var(--accent-warm)" }}>
            Measured Down to the Joule.
          </span>
        </h1>

        <p className="editorial-lead mx-auto mt-6 max-w-2xl text-[1.0625rem] sm:text-[1.125rem]">
          Run one command on your GPU machine to give your entire team a private Chat UI,
          Cursor and Claude Code API keys, Whisper Voice, Private RAG, MCP Tools, and verified
          hardware electricity cost per user.
        </p>

        {/* Interactive One-Command Deploy Box */}
        <div
          id="deploy"
          className="mx-auto mt-10 max-w-2xl rounded-xl border p-4 text-left"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <div
            className="flex items-center justify-between border-b pb-3 mb-3"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <div className="flex items-center gap-2">
              <Terminal className="w-4 h-4" style={{ color: "var(--accent-warm)" }} />
              <button
                type="button"
                onClick={() => setMode("compose")}
                className="px-2.5 py-1 rounded-md text-xs font-medium transition-colors"
                style={{
                  backgroundColor: mode === "compose" ? "var(--bg-subtle)" : "transparent",
                  color: mode === "compose" ? "var(--text-primary)" : "var(--text-muted)",
                }}
              >
                Docker Compose (Full Stack)
              </button>
              <button
                type="button"
                onClick={() => setMode("standalone")}
                className="px-2.5 py-1 rounded-md text-xs font-medium transition-colors"
                style={{
                  backgroundColor: mode === "standalone" ? "var(--bg-subtle)" : "transparent",
                  color: mode === "standalone" ? "var(--text-primary)" : "var(--text-muted)",
                }}
              >
                Single Container
              </button>
            </div>
            <button
              type="button"
              onClick={handleCopy}
              className="flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors"
              style={{
                backgroundColor: "var(--bg-subtle)",
                borderColor: "var(--border-strong)",
                color: "var(--text-primary)",
              }}
            >
              {copied ? (
                <Check className="w-3.5 h-3.5" style={{ color: "var(--accent-warm)" }} />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
          <pre
            className="tabular-mono overflow-x-auto text-xs sm:text-[13px] leading-relaxed rounded-lg p-3 border"
            style={{
              backgroundColor: "var(--bg-subtle)",
              borderColor: "var(--border-subtle)",
              color: "var(--text-primary)",
            }}
          >
            <code>{DEPLOY_COMMANDS[mode]}</code>
          </pre>
        </div>

        <div
          className="mt-6 flex flex-wrap items-center justify-center gap-4 text-xs"
          style={{ color: "var(--text-muted)" }}
        >
          <span className="flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5" style={{ color: "var(--accent-warm)" }} /> Air-gap ready (KULTURA_OFFLINE=true)
          </span>
          <span>·</span>
          <span>No model weights baked into images</span>
          <span>·</span>
          <span>Non-root hardened containers</span>
        </div>
      </div>
    </section>
  );
}
