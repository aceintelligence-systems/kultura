"use client";

import { useState, useRef, useEffect } from "react";
import { Gauge, Minimize2, Loader2 } from "lucide-react";
import type { ChatInferenceSettings, Message } from "@/types/chat";
import type { ModelInfo } from "@/types/provider";
import { useAuthorization } from "@/context/authorization-context";
import { calculateContextWindow, formatTokenCount } from "@/lib/context-window";
import { ContextWindowPanel } from "./context-window-panel";

interface ContextWindowControlsProps {
  messages?: Message[];
  draftText?: string;
  selectedProvider?: string;
  selectedModel?: string;
  modelInfo?: ModelInfo;
  providerModels?: ModelInfo[];
  activeSessionId?: string | null;
  settings?: ChatInferenceSettings;
  onUpdateSettings?: (next: Partial<ChatInferenceSettings>) => void;
  onCompactSession?: () => Promise<void> | void;
  isCompacting?: boolean;
  isGenerating?: boolean;
}

export function ContextWindowControls({
  messages = [],
  draftText = "",
  selectedProvider,
  selectedModel,
  modelInfo,
  providerModels = [],
  activeSessionId,
  settings,
  onUpdateSettings,
  onCompactSession,
  isCompacting = false,
  isGenerating = false,
}: ContextWindowControlsProps) {
  const [isOpen, setIsOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);
  const { can } = useAuthorization();
  const canManageSession = can("sessions:manage");

  useEffect(() => {
    if (!isOpen) return;
    function onDocClick(e: MouseEvent) {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) setIsOpen(false);
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [isOpen]);

  const ctx = calculateContextWindow({
    messages,
    provider: selectedProvider,
    modelInfo,
    settings,
    draftText,
  });
  const isNearLimit = ctx.percentUsed >= 75;
  const canCompact =
    Boolean(onCompactSession) &&
    canManageSession &&
    Boolean(activeSessionId) &&
    messages.length >= 2 &&
    !isGenerating &&
    !isCompacting;

  const compactHint = !canManageSession
    ? "Missing permission sessions:manage"
    : !activeSessionId || messages.length < 2
      ? "Send at least 2 messages before compacting session"
      : "Summarize older turns into a checkpoint to free context space";

  return (
    <div className="relative flex items-center gap-1.5" ref={popoverRef}>
      <button
        type="button"
        onClick={() => setIsOpen((v) => !v)}
        aria-label="Inspect model context window"
        title={`Context window: ${ctx.usedTokens.toLocaleString()} / ${ctx.activeLimit.toLocaleString()} tokens (${ctx.percentUsed}%)`}
        className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
          isOpen || isNearLimit
            ? "bg-[var(--bg-elevated)] text-[var(--accent-warm)] border-[var(--accent-warm)]"
            : "text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] border-transparent"
        }`}
      >
        <Gauge size={13} />
        <span className="font-mono tabular-nums text-[11px]">
          Ctx {formatTokenCount(ctx.usedTokens)} | {formatTokenCount(ctx.activeLimit)}
        </span>
      </button>

      {canManageSession && (
        <button
          type="button"
          onClick={() => canCompact && onCompactSession?.()}
          disabled={!canCompact}
          aria-label="Compact session context"
          title={compactHint}
          className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${
            canCompact
              ? "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] border-[var(--border-subtle)] cursor-pointer"
              : "text-[var(--text-muted)] opacity-55 border-transparent cursor-not-allowed"
          }`}
        >
          {isCompacting ? <Loader2 size={12} className="animate-spin" /> : <Minimize2 size={12} />}
          <span>{isCompacting ? "Compacting" : "Compact"}</span>
        </button>
      )}

      {isOpen && (
        <ContextWindowPanel
          ctx={ctx}
          selectedProvider={selectedProvider}
          selectedModel={selectedModel}
          providerModels={providerModels}
          settings={settings}
          onUpdateSettings={onUpdateSettings}
          onClose={() => setIsOpen(false)}
        />
      )}
    </div>
  );
}
