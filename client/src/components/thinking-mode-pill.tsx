"use client";

import { Brain, Zap } from "lucide-react";
import type { ChatInferenceSettings } from "@/types/chat";

interface ThinkingModeControlsProps {
  settings: ChatInferenceSettings;
  onUpdateSettings: (newSettings: Partial<ChatInferenceSettings>) => void;
}

export function ThinkingModeControls({ settings, onUpdateSettings }: ThinkingModeControlsProps) {
  return (
    <div className="flex items-center gap-1.5">
      <button
        type="button"
        onClick={() => onUpdateSettings({ enable_thinking: !settings.enable_thinking })}
        className={`flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
          settings.enable_thinking
            ? "bg-[var(--bg-elevated)] text-[var(--accent-warm)] border-[var(--accent-warm)]"
            : "bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]"
        }`}
        title={
          settings.enable_thinking
            ? "Thinking Mode ON: Model performs reasoning before outputting answer"
            : "Fast Mode ON: Thinking is bypassed for instant answers"
        }
      >
        {settings.enable_thinking ? (
          <>
            <Brain size={12} />
            <span>Think</span>
          </>
        ) : (
          <>
            <Zap size={12} />
            <span>Fast</span>
          </>
        )}
      </button>

      {settings.enable_thinking && (
        <div className="flex items-center gap-0.5 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-full p-0.5 text-[10px] font-mono">
          {[
            { label: "Full", value: null, title: "Uncapped Thinking" },
            { label: "1k", value: 1024, title: "Max 1024 thinking tokens" },
            { label: "2k", value: 2048, title: "Max 2048 thinking tokens" },
            { label: "4k", value: 4096, title: "Max 4096 thinking tokens" },
          ].map((item) => {
            const isSelected =
              item.value === null
                ? settings.reasoning_budget === null || settings.reasoning_budget === undefined
                : settings.reasoning_budget === item.value;
            return (
              <button
                key={item.label}
                type="button"
                onClick={() => onUpdateSettings({ reasoning_budget: item.value })}
                className={`px-2 py-0.5 rounded-full transition cursor-pointer ${
                  isSelected
                    ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] font-medium"
                    : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                }`}
                title={item.title}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
