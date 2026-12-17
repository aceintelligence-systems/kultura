"use client";

import { SlidersHorizontal, RotateCcw, X } from "lucide-react";
import type { ChatInferenceSettings } from "@/types/chat";
import { SYSTEM_PROMPT_PRESETS, type SystemPromptPreset } from "@/lib/chat-presets";

interface ChatSettingsPanelProps {
  settings: ChatInferenceSettings;
  onUpdateSettings: (newSettings: Partial<ChatInferenceSettings>) => void;
  onApplyPreset: (preset: SystemPromptPreset) => void;
  onReset: () => void;
  onClose: () => void;
}

export function ChatSettingsPanel({
  settings,
  onUpdateSettings,
  onApplyPreset,
  onReset,
  onClose,
}: ChatSettingsPanelProps) {
  return (
    <div
      className="absolute bottom-full mb-2 left-0 z-50 w-80 sm:w-96 rounded-xl border p-4 flex flex-col gap-4"
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: "var(--border-subtle)",
        color: "var(--text-primary)",
      }}
    >
      <div className="flex items-center justify-between pb-2.5 border-b border-[var(--border-subtle)]">
        <div className="flex items-center gap-2">
          <SlidersHorizontal size={14} className="text-[var(--accent-warm)]" />
          <h3 className="editorial-eyebrow">Inference &amp; Prompt Controls</h3>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onReset}
            title="Reset to defaults"
            className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition cursor-pointer"
          >
            <RotateCcw size={12} />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition cursor-pointer"
          >
            <X size={13} />
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <label className="text-[11px] font-medium text-[var(--text-muted)]">Quick Presets</label>
        <div className="flex flex-wrap gap-1.5">
          {SYSTEM_PROMPT_PRESETS.map((preset) => {
            const isActive =
              settings.system_prompt === preset.systemPrompt &&
              settings.temperature === preset.temperature;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onApplyPreset(preset)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition cursor-pointer ${
                  isActive
                    ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] border-[var(--accent-primary)]"
                    : "bg-[var(--bg-elevated)] hover:border-[var(--border-strong)] text-[var(--text-secondary)] border-[var(--border-subtle)]"
                }`}
                title={preset.description}
              >
                {preset.name}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <label className="text-[11px] font-medium text-[var(--text-muted)]">Custom System Prompt</label>
          {settings.system_prompt && (
            <button
              type="button"
              onClick={() => onUpdateSettings({ system_prompt: "" })}
              className="text-[10px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>
        <textarea
          value={settings.system_prompt || ""}
          onChange={(e) => onUpdateSettings({ system_prompt: e.target.value })}
          placeholder="e.g. You are an expert engineer. Keep code concise, safe, and strictly typed..."
          rows={3}
          className="w-full text-xs rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-strong)] p-2.5 text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-warm)] resize-none"
        />
      </div>

      <div className="flex flex-col gap-3 pt-2 border-t border-[var(--border-subtle)]">
        <div className="flex flex-col gap-1">
          <div className="flex justify-between items-center text-[11px]">
            <span className="text-[var(--text-secondary)]">Temperature</span>
            <span className="font-mono text-[var(--text-primary)]">{settings.temperature.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min="0.0"
            max="1.5"
            step="0.05"
            value={settings.temperature}
            onChange={(e) => onUpdateSettings({ temperature: parseFloat(e.target.value) })}
            className="w-full accent-[var(--accent-warm)] h-1 bg-[var(--bg-elevated)] rounded-lg cursor-pointer"
          />
          <div className="flex justify-between text-[9px] text-[var(--text-muted)] font-mono">
            <span>0.0 (Strict)</span>
            <span>0.7 (Balanced)</span>
            <span>1.5 (Creative)</span>
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <div className="flex justify-between items-center text-[11px]">
            <span className="text-[var(--text-secondary)]" title="Prevents repetitive loops in llama.cpp">
              Repeat Penalty
            </span>
            <span className="font-mono text-[var(--text-primary)]">{settings.repeat_penalty.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min="1.0"
            max="1.5"
            step="0.05"
            value={settings.repeat_penalty}
            onChange={(e) => onUpdateSettings({ repeat_penalty: parseFloat(e.target.value) })}
            className="w-full accent-[var(--accent-warm)] h-1 bg-[var(--bg-elevated)] rounded-lg cursor-pointer"
          />
        </div>

        <div className="flex flex-col gap-1">
          <div className="flex justify-between items-center text-[11px]">
            <span className="text-[var(--text-secondary)]">Answer Max Tokens</span>
            <span className="font-mono text-[var(--text-primary)]">{settings.max_tokens}</span>
          </div>
          <input
            type="range"
            min="256"
            max="4096"
            step="128"
            value={settings.max_tokens}
            onChange={(e) => onUpdateSettings({ max_tokens: parseInt(e.target.value, 10) })}
            className="w-full accent-[var(--accent-warm)] h-1 bg-[var(--bg-elevated)] rounded-lg cursor-pointer"
          />
        </div>
      </div>
    </div>
  );
}
