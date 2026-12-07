"use client";

import { Moon, Sun } from "lucide-react";

interface MarketingNavProps {
  isDark: boolean;
  onToggleTheme: () => void;
}

export function MarketingNav({ isDark, onToggleTheme }: MarketingNavProps) {
  return (
    <header
      className="sticky top-0 z-50 border-b"
      style={{
        backgroundColor: "var(--bg-canvas)",
        borderColor: "var(--border-subtle)",
      }}
    >
      <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
        <a href="#" className="flex items-center gap-3">
          <img
            src="/images/Kultura.png"
            alt="Kultura Logo"
            className="h-7 w-auto object-contain"
          />
          <span
            className="editorial-eyebrow rounded-full border px-2.5 py-0.5 !text-[10px]"
            style={{
              backgroundColor: "var(--bg-subtle)",
              borderColor: "var(--border-subtle)",
            }}
          >
            Self-Hosted AI
          </span>
        </a>

        <nav
          className="hidden md:flex items-center gap-8 text-[14px]"
          style={{ color: "var(--text-secondary)" }}
        >
          <a href="#features" className="hover:text-[var(--text-primary)] transition-colors">
            Capabilities
          </a>
          <a href="#preview" className="hover:text-[var(--text-primary)] transition-colors">
            Workspace
          </a>
          <a href="#architecture" className="hover:text-[var(--text-primary)] transition-colors">
            Architecture
          </a>
          <a href="#deploy" className="hover:text-[var(--text-primary)] transition-colors">
            Deploy
          </a>
        </nav>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
            className="flex h-8 w-8 items-center justify-center rounded-md border transition-colors"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-strong)",
              color: "var(--text-secondary)",
            }}
          >
            {isDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          </button>

          <a
            href="https://github.com/OMCHOKSI108/kultura"
            target="_blank"
            rel="noreferrer"
            className="rounded-md border px-3.5 py-1.5 text-xs font-medium transition-colors"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-strong)",
              color: "var(--text-primary)",
            }}
          >
            GitHub
          </a>

          <a
            href="#deploy"
            className="rounded-md px-3.5 py-1.5 text-xs font-medium transition-opacity hover:opacity-90"
            style={{
              backgroundColor: "var(--accent-primary)",
              color: "var(--accent-primary-fg)",
            }}
          >
            Get Started
          </a>
        </div>
      </div>
    </header>
  );
}
