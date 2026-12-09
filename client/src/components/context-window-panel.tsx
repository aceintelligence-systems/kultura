"use client";

import { Gauge, X } from "lucide-react";
import type { ChatInferenceSettings } from "@/types/chat";
import type { ModelInfo } from "@/types/provider";
import { formatTokenCount, type ContextWindowSummary } from "@/lib/context-window";

const NUM_CTX_PRESETS = [
  { label: "Auto", value: null },
  { label: "2k", value: 2048 },
  { label: "4k", value: 4096 },
  { label: "8k", value: 8192 },
  { label: "16k", value: 16384 },
];

interface ContextWindowPanelProps {
  ctx: ContextWindowSummary;
  selectedProvider?: string;
  selectedModel?: string;
  providerModels: ModelInfo[];
  settings?: ChatInferenceSettings;
  onUpdateSettings?: (next: Partial<ChatInferenceSettings>) => void;
  onClose: () => void;
}

export function ContextWindowPanel({
  ctx,
  selectedProvider,
  selectedModel,
  providerModels,
  settings,
  onUpdateSettings,
  onClose,
}: ContextWindowPanelProps) {
  const isNearLimit = ctx.percentUsed >= 75;

  return (
    <div
      className="absolute bottom-full mb-2 left-0 z-50 w-80 sm:w-96 rounded-xl border p-4 flex flex-col gap-3"
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: "var(--border-subtle)",
        color: "var(--text-primary)",
      }}
    >
      <div className="flex items-center justify-between pb-2 border-b border-[var(--border-subtle)]">
        <div className="flex items-center gap-2">
          <Gauge size={14} className="text-[var(--accent-warm)]" />
          <h3 className="editorial-eyebrow">Context Window Telemetry</h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
        >
          <X size={13} />
        </button>
      </div>

      <div className="rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-2.5 flex flex-col gap-1.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-[var(--text-primary)] truncate">
            {selectedModel || "No model selected"}
          </span>
          <span className="font-mono text-[10px] text-[var(--text-muted)] uppercase">
            {[ctx.architecture, ctx.parameterSize].filter(Boolean).join(" · ") || selectedProvider}
          </span>
        </div>
        <div className="w-full h-1.5 rounded-full bg-[var(--bg-canvas)] overflow-hidden border border-[var(--border-subtle)]">
          <div
            className="h-full transition-all duration-300"
            style={{
              width: `${ctx.percentUsed}%`,
              backgroundColor: isNearLimit ? "var(--accent-warm)" : "var(--accent-primary)",
            }}
          />
        </div>
        <div className="flex justify-between text-[11px] font-mono tabular-nums text-[var(--text-secondary)]">
          <span>
            {ctx.usedTokens.toLocaleString()} used ({ctx.percentUsed}%)
          </span>
          <span>{ctx.activeLimit.toLocaleString()} runtime cap</span>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-1.5 text-[11px]">
        <div className="rounded-md border border-[var(--border-subtle)] px-2.5 py-1.5">
          <div className="text-[var(--text-muted)]">Native Model Max</div>
          <div className="font-mono tabular-nums font-medium">
            {ctx.nativeLimit ? `${ctx.nativeLimit.toLocaleString()} tok` : "Model default"}
          </div>
        </div>
        <div className="rounded-md border border-[var(--border-subtle)] px-2.5 py-1.5">
          <div className="text-[var(--text-muted)]">Headroom Remaining</div>
          <div className="font-mono tabular-nums font-medium">
            {ctx.remainingTokens.toLocaleString()} tok
          </div>
        </div>
      </div>

      {onUpdateSettings && (
        <div className="flex flex-col gap-1.5 pt-1 border-t border-[var(--border-subtle)]">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-[var(--text-muted)]">Runtime Window (num_ctx)</span>
            <span className="font-mono text-[10px] text-[var(--text-muted)]">
              {ctx.isFixedSlotEngine ? "Fixed by engine flag" : "Per-request cap"}
            </span>
          </div>
          <div className="flex items-center gap-1 flex-wrap">
            {NUM_CTX_PRESETS.map((p) => {
              const active = (settings?.num_ctx ?? null) === p.value;
              return (
                <button
                  key={p.label}
                  type="button"
                  disabled={ctx.isFixedSlotEngine}
                  onClick={() => onUpdateSettings({ num_ctx: p.value })}
                  className={`px-2 py-0.5 rounded-full text-[11px] font-mono border transition ${
                    active
                      ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] border-[var(--accent-primary)]"
                      : "bg-[var(--bg-canvas)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]"
                  } ${ctx.isFixedSlotEngine ? "opacity-50 cursor-not-allowed" : "cursor-pointer"}`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {providerModels.length > 0 && (
        <div className="flex flex-col gap-1 pt-1 border-t border-[var(--border-subtle)] max-h-44 overflow-y-auto">
          <span className="text-[11px] text-[var(--text-muted)]">
            Model Limits ({selectedProvider})
          </span>
          {providerModels.map((m) => (
            <div
              key={m.id}
              className="flex items-center justify-between text-[11px] font-mono tabular-nums py-0.5"
            >
              <span className="truncate text-[var(--text-secondary)] max-w-[180px]">{m.name}</span>
              <span className="text-[var(--text-muted)]">
                {m.context_length ? `${formatTokenCount(m.context_length)} max` : "default"}
                {m.active_context_length ? ` | ${formatTokenCount(m.active_context_length)} active` : ""}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
