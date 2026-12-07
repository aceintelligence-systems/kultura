"use client";

import React, { useState } from "react";
import { ArrowUpRight, Check, Copy } from "lucide-react";
import { API_CAPABILITIES, ApiCapabilityItem } from "@/lib/landing-data";

type LanguageKey = "python" | "javascript" | "curl";

const LANGUAGE_TABS: { key: LanguageKey; label: string }[] = [
  { key: "python", label: "Python" },
  { key: "javascript", label: "JavaScript" },
  { key: "curl", label: "cURL" },
];

export function LandingApis({ onOpenConsole }: { onOpenConsole: () => void }) {
  const [selectedId, setSelectedId] = useState<string>(API_CAPABILITIES[0].id);
  const [language, setLanguage] = useState<LanguageKey>("python");
  const [copied, setCopied] = useState(false);

  const activeCapability: ApiCapabilityItem =
    API_CAPABILITIES.find((item) => item.id === selectedId) ?? API_CAPABILITIES[0];
  const activeCode = activeCapability[language];

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(activeCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section id="apis" className="mx-auto max-w-6xl px-6 py-20">
      <div className="mb-10 flex flex-col justify-between gap-4 md:flex-row md:items-end">
        <div>
          <p className="editorial-eyebrow">Developer SDKs | OpenAI Compatible</p>
          <h2 className="editorial-display mt-2 text-3xl sm:text-5xl">
            Build anything with Kultura APIs
          </h2>
        </div>
        <button
          type="button"
          onClick={onOpenConsole}
          className="inline-flex w-fit items-center gap-2 rounded-full bg-[#1E2033] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#181920] cursor-pointer"
        >
          Get your API key & get started
          <ArrowUpRight className="h-4 w-4" />
        </button>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="flex flex-col justify-between rounded-3xl border border-[#E5E7EB] bg-white p-5 shadow-[0_14px_40px_rgba(24,25,32,0.04)] sm:p-6">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E7EB] pb-4">
              <div className="flex items-center gap-1.5 rounded-full border border-[#E5E7EB] bg-[#F7F8FB] p-1">
                {LANGUAGE_TABS.map((tab) => {
                  const isCurrent = language === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setLanguage(tab.key)}
                      className={`rounded-full px-3.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                        isCurrent
                          ? "bg-white text-[#181920] shadow-xs"
                          : "text-[#6B7280] hover:text-[#181920]"
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#E5E7EB] bg-[#F7F8FB] px-3 py-1.5 text-xs font-medium text-[#181920] transition-colors hover:border-[#D1D5DB] hover:bg-white cursor-pointer"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-[#059669]" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? "Copied" : "Copy"}
              </button>
            </div>

            <pre className="tabular-mono mt-5 overflow-x-auto rounded-2xl border border-[#E5E7EB] bg-[#F7F8FB] p-4 text-xs leading-relaxed text-[#181920]">
              <code>{activeCode}</code>
            </pre>
          </div>

          <div className="mt-4 flex items-center justify-between border-t border-[#E5E7EB] pt-3 text-xs text-[#6B7280]">
            <span>Endpoint: localhost:8000</span>
            <span className="tabular-mono">Bearer Auth | Zero Telemetry Egress</span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {API_CAPABILITIES.map((cap) => {
            const isSelected = cap.id === activeCapability.id;
            return (
              <button
                key={cap.id}
                type="button"
                onClick={() => setSelectedId(cap.id)}
                className={`flex flex-col justify-between rounded-3xl border p-6 text-left transition-all cursor-pointer ${
                  isSelected
                    ? "border-[#1E2033] bg-white shadow-[0_12px_32px_rgba(24,25,32,0.06)]"
                    : "border-[#E5E7EB] bg-[#F7F8FB] hover:border-[#D1D5DB] hover:bg-white"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span
                      style={{ backgroundColor: cap.accentColor }}
                      className="inline-block h-2.5 w-2.5 rounded-full"
                    />
                    <span className="tabular-mono text-[11px] font-medium uppercase tracking-wider text-[#6B7280]">
                      {cap.id}
                    </span>
                  </div>
                  <h3 className="editorial-display mt-4 text-2xl text-[#181920]">{cap.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#4B5563]">{cap.subtitle}</p>
                </div>
                <span className="mt-5 inline-flex items-center gap-1 text-xs font-medium text-[#181920]">
                  Inspect snippet
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
