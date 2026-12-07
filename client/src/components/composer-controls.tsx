"use client";

import React from "react";
import { Square, Globe, Mic, Loader2, Plus, ArrowUp } from "lucide-react";
import type { ChatInferenceSettings } from "@/types/chat";
import { ChatSettingsPopover } from "./chat-settings-popover";
import { ThinkingModeControls } from "./thinking-mode-pill";

interface ComposerControlsProps {
  fileRef: React.RefObject<HTMLInputElement | null>;
  onFilesSelected: (files: FileList | null) => void;
  settings?: ChatInferenceSettings;
  onUpdateSettings?: (newSettings: Partial<ChatInferenceSettings>) => void;
  recording: boolean;
  transcribing: boolean;
  isGenerating?: boolean;
  canSend: boolean;
  onToggleVoice: () => void;
  onStop?: () => void;
  onSend: () => void;
}

export function ComposerControls({
  fileRef,
  onFilesSelected,
  settings,
  onUpdateSettings,
  recording,
  transcribing,
  isGenerating,
  canSend,
  onToggleVoice,
  onStop,
  onSend,
}: ComposerControlsProps) {
  return (
    <div className="flex items-center justify-between px-3 py-2 border-t border-[var(--border-subtle)]">
      <div className="flex items-center gap-2 flex-wrap">
        <button
          onClick={() => fileRef.current?.click()}
          type="button"
          aria-label="Attach file"
          className="text-[var(--text-muted)] hover:text-[var(--text-primary)] transition p-1 rounded-md shrink-0 cursor-pointer"
          title="Attach image or file for inference"
        >
          <Plus size={15} />
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/*,.txt,.pdf,.md,.json"
          multiple
          className="hidden"
          onChange={(e) => onFilesSelected(e.target.files)}
        />

        {settings && onUpdateSettings && (
          <ThinkingModeControls settings={settings} onUpdateSettings={onUpdateSettings} />
        )}

        {settings && onUpdateSettings && (
          <button
            type="button"
            onClick={() => onUpdateSettings({ web_search: !settings.web_search })}
            className={`flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
              settings.web_search
                ? "bg-[var(--bg-elevated)] text-[var(--accent-warm)] border-[var(--accent-warm)]"
                : "text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] border-transparent"
            }`}
            title={
              settings.web_search
                ? "Live Web Search: Active (Grounded with real-time web results)"
                : "Live Web Search: Off (Click to enable)"
            }
          >
            <Globe size={12} />
            <span>Web</span>
            {settings.web_search && <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent-warm)]" />}
          </button>
        )}

        {settings && onUpdateSettings && (
          <ChatSettingsPopover settings={settings} onUpdateSettings={onUpdateSettings} />
        )}
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onToggleVoice}
          disabled={transcribing || isGenerating}
          aria-label={recording ? "Stop voice recording" : "Voice input (Whisper STT)"}
          title={recording ? "Recording... Click to transcribe" : "Voice input (Whisper STT)"}
          className={`flex items-center justify-center rounded-full border transition-colors cursor-pointer ${
            recording
              ? "bg-[var(--accent-warm)] border-[var(--accent-warm)] text-white"
              : "bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          }`}
          style={{ width: 30, height: 30 }}
        >
          {transcribing ? <Loader2 size={14} className="animate-spin" /> : <Mic size={14} />}
        </button>

        {isGenerating ? (
          <button
            onClick={onStop}
            type="button"
            aria-label="Stop generating"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-red-600 hover:bg-red-500 text-white text-xs font-medium transition-colors cursor-pointer"
            title="Stop generating (Esc)"
          >
            <Square size={11} fill="currentColor" />
            <span>Stop</span>
          </button>
        ) : (
          <button
            onClick={onSend}
            disabled={!canSend}
            type="button"
            aria-label="Send message"
            className="flex items-center justify-center rounded-full border transition-colors"
            style={{
              width: 30,
              height: 30,
              backgroundColor: canSend ? "var(--accent-primary)" : "var(--bg-elevated)",
              borderColor: canSend ? "var(--accent-primary)" : "var(--border-subtle)",
              color: canSend ? "var(--accent-primary-fg)" : "var(--text-muted)",
              cursor: canSend ? "pointer" : "not-allowed",
              flexShrink: 0,
            }}
          >
            <ArrowUp size={14} />
          </button>
        )}
      </div>
    </div>
  );
}
