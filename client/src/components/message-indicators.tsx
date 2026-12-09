"use client";

import { useEffect, useState } from "react";
import { Globe, ChevronDown, ExternalLink, FileText } from "lucide-react";
import type { WebSource } from "@/types/chat";

export function SourcesStrip({ sources }: { sources: WebSource[] }) {
  const [isExpanded, setIsExpanded] = useState(true);
  if (!sources || sources.length === 0) return null;

  return (
    <div className="mb-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5">
      <div
        className="flex items-center justify-between cursor-pointer select-none"
        onClick={() => setIsExpanded(!isExpanded)}
      >
        <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)]">
          <Globe size={13} className="text-[var(--accent-warm)]" />
          <span>Cited Sources</span>
          <span className="px-1.5 py-0.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[10px] text-[var(--text-muted)] font-mono">
            {sources.length}
          </span>
        </div>
        <button
          type="button"
          className="text-[var(--text-muted)] hover:text-[var(--text-primary)] p-0.5 transition"
          aria-label="Toggle sources"
        >
          <ChevronDown size={13} className={`transition-transform duration-200 ${isExpanded ? "rotate-180" : ""}`} />
        </button>
      </div>

      {isExpanded && (
        <div className="flex flex-wrap gap-2 pt-2.5 mt-2 border-t border-[var(--border-subtle)]">
          {sources.map((src) => {
            const isDoc = src.type === "document" || src.url?.startsWith("#rag");
            if (isDoc) {
              return (
                <span
                  key={`${src.index}-${src.title}-${src.domain}`}
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] max-w-[280px]"
                  title={`${src.title}\n\n${src.snippet}`}
                >
                  <span className="font-mono text-[10px] text-[var(--accent-warm)] font-medium shrink-0">[{src.index}]</span>
                  <FileText size={12} className="text-[var(--accent-warm)] shrink-0" />
                  <span className="truncate text-[11px] font-medium text-[var(--text-primary)]">{src.title}</span>
                  <span className="text-[10px] font-mono text-[var(--text-muted)] shrink-0">· {src.domain}</span>
                </span>
              );
            }
            return (
              <a
                key={`${src.index}-${src.url}`}
                href={src.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--bg-elevated)] hover:border-[var(--border-strong)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition group max-w-[280px]"
                title={`${src.title}\n\n${src.snippet}`}
              >
                <span className="font-mono text-[10px] text-[var(--accent-warm)] font-medium shrink-0">[{src.index}]</span>
                <img
                  src={`https://www.google.com/s2/favicons?domain=${src.domain}&sz=16`}
                  alt=""
                  className="w-3.5 h-3.5 rounded-xs shrink-0"
                  onError={(e) => {
                    (e.target as HTMLElement).style.display = "none";
                  }}
                />
                <span className="truncate text-[11px] group-hover:underline">{src.title || src.domain}</span>
                <span className="text-[10px] text-[var(--text-muted)] shrink-0">· {src.domain}</span>
                <ExternalLink size={10} className="text-[var(--text-muted)] group-hover:text-[var(--text-primary)] shrink-0 ml-auto" />
              </a>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function SearchingWebIndicator() {
  return (
    <div className="flex items-center gap-2 py-1.5 px-3 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-strong)] text-xs font-mono text-[var(--text-secondary)] w-fit mb-3">
      <Globe size={13} className="animate-spin text-[var(--accent-warm)]" />
      <span>Searching the web for latest context...</span>
    </div>
  );
}

export function GeneratingIndicator({ createdAt }: { createdAt?: string }) {
  const [elapsed, setElapsed] = useState("0.1s");
  useEffect(() => {
    const start = createdAt ? new Date(createdAt).getTime() : Date.now();
    const timer = setInterval(() => {
      const sec = Math.max(0.1, (Date.now() - start) / 1000).toFixed(1);
      setElapsed(`${sec}s`);
    }, 100);
    return () => clearInterval(timer);
  }, [createdAt]);

  return (
    <div className="flex items-center gap-2.5 py-2 px-3 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs font-mono text-[var(--text-secondary)] w-fit mb-3">
      <span className="relative inline-flex rounded-full h-2 w-2 bg-[var(--accent-warm)]" />
      <span className="font-medium">Evaluating context &amp; generating...</span>
      <span className="text-[var(--text-muted)]">({elapsed})</span>
    </div>
  );
}
