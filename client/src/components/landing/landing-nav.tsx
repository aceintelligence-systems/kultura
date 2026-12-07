"use client";

import { useState, useRef, useEffect } from "react";
import { ArrowUpRight, ChevronDown, Menu, X } from "lucide-react";

const NAV_DROPDOWNS = [
  {
    id: "products",
    label: "Products",
    items: [
      { title: "Workspace Chat", desc: "Streaming inference & reasoning traces", href: "#playground" },
      { title: "GGUF Model Hub", desc: "VRAM fit check & one-click downloads", href: "#playground" },
      { title: "Voice & RAG Studio", desc: "Whisper STT, Kokoro TTS & pgvector", href: "#cowork" },
      { title: "Energy & Cost Ledger", desc: "10 Hz NVML accounting per user", href: "#playground" },
    ],
  },
  {
    id: "developers",
    label: "Developers",
    items: [
      { title: "OpenAI /v1 API", desc: "Drop-in endpoint for Cursor & Claude Code", href: "#apis" },
      { title: "MCP Gateway", desc: "Standardized local tool execution", href: "#cowork" },
      { title: "API Keys & Budgets", desc: "Per-key USD caps & rate limits", href: "#apis" },
    ],
  },
  {
    id: "architecture",
    label: "Architecture",
    items: [
      { title: "Zero-Waste VRAM", desc: "Mutual-exclusion GPU slot orchestration", href: "#cowork" },
      { title: "Hardened Topology", desc: "Socket proxy, PG16 & non-root containers", href: "#architecture" },
    ],
  },
];

interface LandingNavProps {
  onOpenConsole: () => void;
  consoleLabel?: string;
}

export function LandingNav({ onOpenConsole, consoleLabel = "Open Console" }: LandingNavProps) {
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const navRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, []);

  return (
    <header className="sticky top-0 z-40 w-full bg-white/95 border-b border-[#E5E7EB]" ref={navRef}>
      <div className="mx-auto max-w-6xl px-6 py-3 flex items-center justify-between gap-4">
        <a href="#" className="flex items-center shrink-0">
          <span className="editorial-display text-2xl tracking-tight text-[#181920]">Kultura</span>
        </a>

        <nav className="hidden lg:flex items-center gap-1 rounded-full bg-[#F7F8FB] border border-[#E5E7EB] p-1">
          {NAV_DROPDOWNS.map((menu) => {
            const active = openMenu === menu.id;
            return (
              <div key={menu.id} className="relative">
                <button
                  type="button"
                  onClick={() => setOpenMenu(active ? null : menu.id)}
                  className={`flex items-center gap-1.5 px-4 py-1.5 rounded-full text-[14px] font-medium transition-colors cursor-pointer ${
                    active ? "bg-white text-[#181920] shadow-xs" : "text-[#4B5563] hover:text-[#181920]"
                  }`}
                >
                  <span>{menu.label}</span>
                  <ChevronDown className={`w-3.5 h-3.5 transition-transform ${active ? "rotate-180" : ""}`} />
                </button>

                {active && (
                  <div className="absolute left-0 top-full mt-2 w-72 rounded-2xl bg-white border border-[#E5E7EB] shadow-lg p-2 z-50">
                    {menu.items.map((item) => (
                      <a
                        key={item.title}
                        href={item.href}
                        onClick={() => setOpenMenu(null)}
                        className="block rounded-xl px-3.5 py-2.5 hover:bg-[#F7F8FB] transition-colors"
                      >
                        <div className="text-xs font-medium text-[#181920]">{item.title}</div>
                        <div className="text-[11px] text-[#6B7280] mt-0.5">{item.desc}</div>
                      </a>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
          <a
            href="#deploy"
            className="px-4 py-1.5 rounded-full text-[14px] font-medium text-[#4B5563] hover:text-[#181920] transition-colors"
          >
            Deploy
          </a>
        </nav>

        <div className="hidden sm:flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenConsole}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#1E2033] hover:bg-[#111322] text-white px-5 py-2 text-[14px] font-medium transition-colors cursor-pointer"
          >
            <span>{consoleLabel}</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
          <a
            href="https://github.com/aceintelligence-systems/kultura"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center rounded-full bg-[#F4F5F8] hover:bg-[#EAECEF] border border-[#E5E7EB] text-[#181920] px-5 py-2 text-[14px] font-medium transition-colors"
          >
            GitHub
          </a>
        </div>

        <button
          type="button"
          onClick={() => setMobileOpen((p) => !p)}
          className="lg:hidden p-2 rounded-full border border-[#E5E7EB] text-[#181920] cursor-pointer"
          aria-label="Toggle menu"
        >
          {mobileOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
        </button>
      </div>

      {mobileOpen && (
        <div className="lg:hidden border-t border-[#E5E7EB] bg-white px-6 py-4 space-y-3">
          {["#playground", "#cowork", "#apis", "#deploy"].map((href, idx) => (
            <a
              key={href}
              href={href}
              onClick={() => setMobileOpen(false)}
              className="block py-1.5 text-sm font-medium text-[#181920]"
            >
              {["Platform Showcase", "Architecture Pillars", "Developer APIs", "Deploy"][idx]}
            </a>
          ))}
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              onOpenConsole();
            }}
            className="w-full rounded-full bg-[#1E2033] text-white py-2 text-sm font-medium cursor-pointer"
          >
            {consoleLabel}
          </button>
        </div>
      )}
    </header>
  );
}
