"use client";

import React, { useState } from "react";
import { AccordionColumnId, AccordionMockFrame } from "./accordion-frames";

interface AccordionColumn {
  id: AccordionColumnId;
  index: string;
  title: string;
  headline: string;
  summary: string;
}

const ACCORDION_COLUMNS: AccordionColumn[] = [
  {
    id: "routing",
    index: "01",
    title: "Multi-Provider Routing",
    headline: "Five inference backends behind one gateway",
    summary:
      "Route across Dockerized Ollama (:11434), llama.cpp (:8080), KoboldCpp (:5001), plus host-bridged LM Studio and Jan.",
  },
  {
    id: "ledger",
    index: "02",
    title: "Cost & Joule Meter",
    headline: "10 Hz NVML power integration & economics",
    summary:
      "Subtract calibrated GPU idle power (25.0 W baseline) via trapezoidal integration and track cost/1M tokens vs cloud APIs.",
  },
  {
    id: "quant",
    index: "03",
    title: "Zero-Waste VRAM",
    headline: "Mutual exclusion built for 4 GB+ GPUs",
    summary:
      "Evict prior models before load with keep_alive: 0, validate GGUF VRAM fit, and auto-unload idle weights after 10 minutes.",
  },
  {
    id: "rbac",
    index: "04",
    title: "RBAC & Air-Gap",
    headline: "Strict multi-tenancy & socket proxy hardening",
    summary:
      "Isolate users with HttpOnly JWT + CSRF, non-root containers, restricted docker-socket-proxy, and KULTURA_OFFLINE=true.",
  },
  {
    id: "integrations",
    index: "05",
    title: "Coding Agents",
    headline: "Self-service kult_ keys for local tooling",
    summary:
      "Connect Cursor, Continue.dev, Aider, Claude Code, Cline, and MCP tools directly to http://localhost:8000/v1.",
  },
];

export function LandingAccordion() {
  const [activeId, setActiveId] = useState<AccordionColumnId>("ledger");

  return (
    <section id="cowork" className="mx-auto max-w-6xl px-6 py-20">
      <div className="mb-10 max-w-2xl">
        <p className="editorial-eyebrow">Kultura Control Architecture</p>
        <h2 className="editorial-display mt-2 text-3xl sm:text-5xl">
          Five sovereign pillars in one unified platform
        </h2>
        <p className="editorial-lead mt-3 text-base">
          Select any pillar below to inspect how Kultura handles local routing, energy accounting, VRAM mutual exclusion, RBAC, and developer tooling.
        </p>
      </div>

      <div className="flex flex-col gap-3 lg:h-[430px] lg:flex-row">
        {ACCORDION_COLUMNS.map((col) => {
          const isActive = col.id === activeId;
          return (
            <div
              key={col.id}
              role="button"
              tabIndex={0}
              aria-expanded={isActive}
              onClick={() => setActiveId(col.id)}
              onMouseEnter={() => setActiveId(col.id)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setActiveId(col.id);
                }
              }}
              className={`group cursor-pointer overflow-hidden rounded-3xl border transition-all duration-300 ${
                isActive
                  ? "border-[#D1D5DB] bg-white p-6 shadow-[0_14px_40px_rgba(24,25,32,0.06)] lg:flex-[2.6]"
                  : "border-[#E5E7EB] bg-[#F7F8FB] p-5 hover:border-[#D1D5DB] hover:bg-white lg:flex-[0.62]"
              }`}
            >
              {isActive ? (
                <div className="flex h-full flex-col justify-between gap-4">
                  <div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="tabular-mono font-medium text-[#4F5CD9]">{col.index}</span>
                      <span className="rounded-full border border-[#E5E7EB] bg-[#F7F8FB] px-3 py-0.5 font-medium text-[#181920]">
                        {col.title}
                      </span>
                    </div>
                    <h3 className="editorial-display mt-3 text-2xl">{col.headline}</h3>
                    <p className="mt-2 text-sm text-[#4B5563]">{col.summary}</p>
                  </div>
                  <AccordionMockFrame id={col.id} />
                </div>
              ) : (
                <div className="flex h-full flex-row items-center justify-between gap-4 lg:flex-col lg:items-start">
                  <span className="tabular-mono text-xs font-medium text-[#6B7280] group-hover:text-[#4F5CD9]">
                    {col.index}
                  </span>
                  <span className="text-sm font-medium text-[#181920] lg:[writing-mode:vertical-rl] lg:rotate-180">
                    {col.title}
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
