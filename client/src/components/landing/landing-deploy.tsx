"use client";

import React, { useState } from "react";
import { ArrowUpRight, Check, Copy, Terminal } from "lucide-react";
import { DEPLOY_COMMANDS } from "@/lib/landing-data";

type DeployMode = "compose" | "standalone";

export function LandingDeploy({
  onOpenConsole,
  consoleLabel = "Open Console",
}: {
  onOpenConsole: () => void;
  consoleLabel?: string;
}) {
  const [mode, setMode] = useState<DeployMode>("compose");
  const [copied, setCopied] = useState(false);

  const commandText = DEPLOY_COMMANDS[mode];

  async function copyCommand() {
    try {
      await navigator.clipboard.writeText(commandText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <>
      <section id="deploy" className="mx-auto max-w-6xl px-6 py-20">
        <div className="rounded-[28px] border border-[#E5E7EB] bg-[#F7F8FB] p-6 sm:p-10">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div>
              <p className="editorial-eyebrow">One-Command Sovereign Deployment</p>
              <h2 className="editorial-display mt-2 text-3xl sm:text-5xl">
                Launch Kultura on Docker with GPU orchestration
              </h2>
            </div>

            <div className="flex w-fit items-center gap-1.5 rounded-full border border-[#E5E7EB] bg-white p-1">
              {(["compose", "standalone"] as DeployMode[]).map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setMode(item)}
                  className={`rounded-full px-4 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                    mode === item
                      ? "bg-[#1E2033] text-white"
                      : "text-[#6B7280] hover:text-[#181920]"
                  }`}
                >
                  {item === "compose" ? "Docker Compose" : "Single Container"}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-8 rounded-2xl border border-[#E5E7EB] bg-white p-5">
            <div className="flex items-center justify-between border-b border-[#E5E7EB] pb-3">
              <span className="tabular-mono flex items-center gap-2 text-xs font-medium text-[#181920]">
                <Terminal className="h-3.5 w-3.5 text-[#C85A32]" />
                {mode === "compose" ? "docker compose --profile all | Full Stack" : "omchoksi/kultura:latest | Standalone"}
              </span>
              <button
                type="button"
                onClick={copyCommand}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#E5E7EB] bg-[#F7F8FB] px-3 py-1 text-xs font-medium text-[#181920] hover:bg-white cursor-pointer"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-[#059669]" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
            <pre className="tabular-mono mt-4 overflow-x-auto text-xs leading-relaxed text-[#181920]">
              <code>{commandText}</code>
            </pre>
          </div>

          <div className="tabular-mono mt-4 flex flex-wrap gap-2 text-xs text-[#6B7280]">
            {[
              "Web UI :3000",
              "Gateway :8000",
              "Ollama :11434",
              "llama.cpp :8080",
              "Whisper :9000",
              "Kokoro :8880",
              "PG16 pgvector :5432",
            ].map((port) => (
              <span key={port} className="rounded-full border border-[#E5E7EB] bg-white px-3 py-1">
                {port}
              </span>
            ))}
          </div>
        </div>
      </section>

      <section id="architecture" className="mx-auto max-w-6xl px-6 pb-20">
        <div className="mb-8 max-w-2xl">
          <p className="editorial-eyebrow">System Topology & Console</p>
          <h2 className="editorial-display mt-2 text-3xl sm:text-5xl">
            Request flow from browser to local silicon
          </h2>
        </div>

        <div className="overflow-hidden rounded-3xl border border-[#E5E7EB] bg-white p-4 shadow-[0_14px_40px_rgba(24,25,32,0.04)] sm:p-6">
          <img
            src="/images/architecture.png"
            alt="Kultura AI Inference Architecture diagram"
            className="h-auto w-full rounded-2xl border border-[#E5E7EB] object-cover"
          />
        </div>

        <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2">
          <figure className="overflow-hidden rounded-3xl border border-[#E5E7EB] bg-white p-4">
            <img
              src="/images/newchatarea.png"
              alt="Kultura clean White-Theme welcome and session composer"
              className="h-auto w-full rounded-2xl border border-[#E5E7EB] object-cover"
            />
            <figcaption className="mt-3 px-1 text-xs font-medium text-[#4B5563]">
              Welcome Composer | Model picker, thinking budget, and live VRAM utilization
            </figcaption>
          </figure>
          <figure className="overflow-hidden rounded-3xl border border-[#E5E7EB] bg-white p-4">
            <img
              src="/images/energy.png"
              alt="Kultura 10Hz NVML Energy and Break-Even Economics view"
              className="h-auto w-full rounded-2xl border border-[#E5E7EB] object-cover"
            />
            <figcaption className="mt-3 px-1 text-xs font-medium text-[#4B5563]">
              Energy & Economics | 10 Hz NVML Joules, tariff accounting, and cloud break-even curve
            </figcaption>
          </figure>
        </div>
      </section>

      <footer className="border-t border-[#E5E7EB] bg-white">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-6 py-12 md:flex-row md:items-center">
          <div>
            <p className="text-sm font-medium text-[#181920]">
              Kultura | Self-Hosted Multi-Provider AI Gateway
            </p>
            <p className="mt-1 text-xs text-[#6B7280]">
              FastAPI :8000 | Next.js 16 :3000 | Zero-Waste 4GB+ VRAM Orchestrator
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-5 text-xs font-medium text-[#4B5563]">
            <a href="#playground" className="hover:text-[#181920]">
              Workspace
            </a>
            <a href="#cowork" className="hover:text-[#181920]">
              Pillars
            </a>
            <a href="#apis" className="hover:text-[#181920]">
              APIs
            </a>
            <a href="#architecture" className="hover:text-[#181920]">
              Architecture
            </a>
            <button
              type="button"
              onClick={onOpenConsole}
              className="inline-flex items-center gap-1 rounded-full bg-[#1E2033] px-4 py-1.5 text-white hover:bg-[#181920] cursor-pointer"
            >
              {consoleLabel}
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </footer>
    </>
  );
}
