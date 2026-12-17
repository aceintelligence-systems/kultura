"use client";

import { Brain, Zap } from "lucide-react";
import type { ChatInferenceSettings } from "@/types/chat";
import type { ModelInfo } from "@/types/provider";

interface ThinkingModeControlsProps {
  settings: ChatInferenceSettings;
  onUpdateSettings: (newSettings: Partial<ChatInferenceSettings>) => void;
  modelInfo?: ModelInfo;
}

const LEVEL_DEFS: Array<{
  level: "fast" | "low" | "medium" | "high";
  label: string;
  defaultBudget: number;
  title: string;
}> = [
  { level: "fast", label: "Fast", defaultBudget: 0, title: "Fast Mode (0 thinking tokens)" },
  { level: "low", label: "Low", defaultBudget: 512, title: "Low thinking budget (512 tok)" },
  { level: "medium", label: "Med", defaultBudget: 1024, title: "Medium thinking budget (1024 tok)" },
  { level: "high", label: "High", defaultBudget: 2048, title: "High thinking budget (2048 tok)" },
];

function resolveActiveLevel(settings: ChatInferenceSettings): "fast" | "low" | "medium" | "high" {
  if (!settings.enable_thinking || settings.think_level === "fast" || settings.reasoning_budget === 0) {
    return "fast";
  }
  if (settings.think_level && ["low", "medium", "high"].includes(settings.think_level)) {
    return settings.think_level;
  }
  const budget = settings.reasoning_budget ?? 1024;
  if (budget <= 512) return "low";
  if (budget <= 1024) return "medium";
  return "high";
}

export function ThinkingModeControls({
  settings,
  onUpdateSettings,
  modelInfo,
}: ThinkingModeControlsProps) {
  const caps = modelInfo?.capabilities;
  const supportsThinking = caps ? caps.supports_thinking : true;
  const supportedLevels = caps?.supported_think_levels || ["fast", "low", "medium", "high"];
  const budgets = caps?.think_budgets || { fast: 0, low: 512, medium: 1024, high: 2048 };
  const activeLevel = supportsThinking ? resolveActiveLevel(settings) : "fast";

  if (caps && !supportsThinking) {
    return (
      <div
        title="Selected model does not use extended thinking"
        className="flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium border bg-[var(--bg-elevated)] text-[var(--text-muted)] border-[var(--border-subtle)] opacity-60 cursor-not-allowed select-none"
      >
        <Zap size={12} />
        <span>Fast</span>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-1 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-full p-0.5 text-[11px]">
      {LEVEL_DEFS.filter((d) => supportedLevels.includes(d.level)).map((item) => {
        const budget = budgets[item.level] ?? item.defaultBudget;
        const isSelected = activeLevel === item.level;
        const isFast = item.level === "fast";
        const budgetTag = isFast ? "" : budget >= 1024 ? ` (${Math.round(budget / 1024)}k)` : ` (${budget})`;
        return (
          <button
            key={item.level}
            type="button"
            onClick={() =>
              onUpdateSettings({
                enable_thinking: !isFast,
                think_level: item.level,
                reasoning_budget: budget,
              })
            }
            title={isFast ? item.title : `${item.label} thinking (${budget} tok budget)`}
            className={`flex items-center gap-1 px-2 py-0.5 rounded-full font-medium transition cursor-pointer ${
              isSelected
                ? isFast
                  ? "bg-[var(--bg-elevated)] text-[var(--text-primary)] border border-[var(--border-strong)]"
                  : "bg-[var(--bg-elevated)] text-[var(--accent-warm)] border border-[var(--accent-warm)]"
                : "text-[var(--text-muted)] hover:text-[var(--text-primary)] border border-transparent"
            }`}
          >
            {isFast ? <Zap size={11} /> : item.level === "low" ? <Brain size={11} /> : null}
            <span>{item.label}</span>
            {budgetTag && (
              <span className="font-mono text-[9px] opacity-80">{budgetTag}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
