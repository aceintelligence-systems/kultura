"use client";

import { useState, useEffect, useRef } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import type { ThinkingStep } from "@/types/chat";
import { ThinkingMarkdown } from "./thinking-markdown";

function Spinner() {
  return (
    <svg className="animate-spin w-3 h-3" style={{ color: "var(--accent-warm)" }} viewBox="0 0 24 24" fill="none">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
    </svg>
  );
}

interface ThinkingBlockProps {
  steps?: ThinkingStep[];
  thinkingText?: string;
  isThinking: boolean;
  durationMs: number;
  thinkLevel?: string;
  thinkTokens?: number;
  thinkBudget?: number;
  thinkCapped?: boolean;
  sourceBadge?: string | null;
}

const LEVEL_LABELS: Record<string, string> = {
  fast: "Fast",
  low: "Low",
  medium: "Med",
  high: "High",
};

export function ThinkingBlock({
  steps = [],
  thinkingText = "",
  isThinking,
  durationMs,
  thinkLevel,
  thinkTokens = 0,
  thinkBudget = 0,
  thinkCapped = false,
  sourceBadge = null,
}: ThinkingBlockProps) {
  const [expanded, setExpanded] = useState(isThinking);
  const [liveDuration, setLiveDuration] = useState(durationMs);
  const startRef = useRef<number | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const wasThinkingRef = useRef(isThinking);
  const userToggledRef = useRef(false);
  const isAtBottomRef = useRef(true);

  useEffect(() => {
    if (isThinking && !wasThinkingRef.current) {
      userToggledRef.current = false;
      isAtBottomRef.current = true;
      setExpanded(true);
    } else if (!isThinking && wasThinkingRef.current && !userToggledRef.current) {
      setExpanded(false);
    }
    wasThinkingRef.current = isThinking;
  }, [isThinking]);

  useEffect(() => {
    if (isThinking) {
      if (!startRef.current) startRef.current = Date.now() - durationMs;
      const timer = setInterval(() => {
        if (startRef.current) setLiveDuration(Date.now() - startRef.current);
      }, 100);
      return () => clearInterval(timer);
    } else {
      startRef.current = null;
      if (durationMs > 0) setLiveDuration(durationMs);
    }
  }, [isThinking, durationMs]);

  useEffect(() => {
    if (isThinking && expanded && isAtBottomRef.current && contentRef.current) {
      contentRef.current.scrollTop = contentRef.current.scrollHeight;
    }
  }, [isThinking, expanded, thinkingText]);

  const hasContent = steps.length > 0 || (thinkingText && thinkingText.trim().length > 0);
  if (!hasContent && !isThinking) return null;

  const displayMs = durationMs > 0 ? durationMs : liveDuration;
  const seconds = (displayMs / 1000).toFixed(1);
  const levelText = LEVEL_LABELS[thinkLevel || ""] || (thinkBudget > 0 ? "Think" : "");
  const estTokens = thinkTokens > 0 ? thinkTokens : thinkingText ? Math.max(1, Math.round(thinkingText.length / 3.8)) : 0;
  const budgetPct = thinkBudget > 0 ? Math.min(100, Math.round((estTokens / thinkBudget) * 100)) : 0;
  const isNearBudget = budgetPct >= 85;

  const tokenPart =
    thinkBudget > 0
      ? ` (${estTokens} / ${thinkBudget} tok)`
      : estTokens > 0
        ? ` (${estTokens} tok)`
        : "";
  const prefix = isThinking ? "Thinking" : "Thought";
  const levelPart = levelText ? ` · ${levelText}` : "";
  const label = `${prefix}${levelPart}${tokenPart} · ${seconds}s`;

  return (
    <div
      className="rounded-xl overflow-hidden mb-4 border transition-colors"
      style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-surface)" }}
    >
      <button
        type="button"
        onClick={() => {
          userToggledRef.current = true;
          setExpanded((p) => !p);
        }}
        className="flex items-center justify-between gap-2 w-full px-3.5 py-2 text-left transition-colors hover:bg-[var(--bg-elevated)] cursor-pointer"
      >
        <span className="flex items-center gap-2 min-w-0">
          <span style={{ color: "var(--text-muted)" }}>
            {expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          </span>
          {isThinking && <Spinner />}
          <span
            className="text-xs font-mono font-medium truncate"
            style={{ color: isThinking ? "var(--accent-warm)" : "var(--text-muted)" }}
          >
            {label}
          </span>
        </span>
        {sourceBadge && (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)] shrink-0">
            {sourceBadge}
          </span>
        )}
      </button>

      {thinkBudget > 0 && (
        <div className="w-full h-0.5 bg-[var(--bg-elevated)]">
          <div
            className={`h-full transition-all duration-200 ${isNearBudget ? "bg-amber-500" : "bg-[var(--accent-warm)]"}`}
            style={{ width: `${budgetPct}%` }}
          />
        </div>
      )}

      {expanded && (
        <div
          ref={contentRef}
          onScroll={() => {
            const el = contentRef.current;
            if (el) isAtBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight <= 40;
          }}
          className="px-4 py-3 max-h-80 overflow-y-auto border-t"
          style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-canvas)" }}
        >
          {thinkingText ? (
            <ThinkingMarkdown content={thinkingText} />
          ) : (
            <div className="flex flex-col gap-2">
              {steps.map((step, i) => (
                <div key={step.id} className="flex gap-2 text-xs leading-5" style={{ color: "var(--text-secondary)" }}>
                  <span className="font-mono font-medium shrink-0" style={{ color: "var(--accent-warm)" }}>
                    {i + 1}.
                  </span>
                  <div className="flex-1">
                    <ThinkingMarkdown content={step.text} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {thinkCapped && (
        <div className="px-3.5 py-1.5 border-t border-[var(--border-subtle)] bg-[var(--bg-shell)] text-[10px] font-mono text-[var(--text-muted)]">
          Thought capped at {thinkBudget || estTokens} tok · Answer generated
        </div>
      )}
    </div>
  );
}
