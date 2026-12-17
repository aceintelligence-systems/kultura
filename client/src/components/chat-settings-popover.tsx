"use client";

import { useState, useRef, useEffect } from "react";
import { SlidersHorizontal } from "lucide-react";
import type { ChatInferenceSettings } from "@/types/chat";
import { SYSTEM_PROMPT_PRESETS, type SystemPromptPreset } from "@/lib/chat-presets";
import { ChatSettingsPanel } from "./chat-settings-panel";

export { SYSTEM_PROMPT_PRESETS, type SystemPromptPreset };

interface ChatSettingsPopoverProps {
  settings: ChatInferenceSettings;
  onUpdateSettings: (newSettings: Partial<ChatInferenceSettings>) => void;
}

export function ChatSettingsPopover({ settings, onUpdateSettings }: ChatSettingsPopoverProps) {
  const [isOpen, setIsOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isOpen]);

  function applyPreset(preset: SystemPromptPreset) {
    onUpdateSettings({
      system_prompt: preset.systemPrompt,
      temperature: preset.temperature,
      repeat_penalty: preset.repeatPenalty,
      max_tokens: preset.maxTokens,
      enable_thinking: preset.enableThinking,
      reasoning_budget: preset.reasoningBudget,
    });
  }

  function handleReset() {
    onUpdateSettings({
      system_prompt: "",
      temperature: 0.7,
      repeat_penalty: 1.1,
      max_tokens: 2048,
      enable_thinking: false,
      think_level: "fast",
      reasoning_budget: 0,
      num_ctx: null,
    });
  }

  const isCustomized =
    Boolean(settings.system_prompt) ||
    settings.temperature !== 0.7 ||
    settings.repeat_penalty !== 1.1 ||
    settings.max_tokens !== 2048 ||
    settings.enable_thinking !== false ||
    Boolean(settings.reasoning_budget);

  return (
    <div className="relative inline-block" ref={popoverRef}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        aria-label="Inference and prompt settings"
        className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
          isOpen || isCustomized
            ? "bg-[var(--bg-elevated)] text-[var(--accent-warm)] border-[var(--accent-warm)]"
            : "text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] border-transparent"
        }`}
        title="Custom System Prompt & Inference Parameters"
      >
        <SlidersHorizontal size={13} />
        <span>Settings</span>
        {isCustomized && <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent-warm)]" />}
      </button>

      {isOpen && (
        <ChatSettingsPanel
          settings={settings}
          onUpdateSettings={onUpdateSettings}
          onApplyPreset={applyPreset}
          onReset={handleReset}
          onClose={() => setIsOpen(false)}
        />
      )}
    </div>
  );
}
