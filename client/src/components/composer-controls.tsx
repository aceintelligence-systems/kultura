"use client";

import React from "react";
import { Square, Globe, Mic, Loader2, ArrowUp, BookOpen, Wrench } from "lucide-react";
import type { ChatInferenceSettings, Message } from "@/types/chat";
import type { ModelInfo } from "@/types/provider";
import { ChatSettingsPopover } from "./chat-settings-popover";
import { ThinkingModeControls } from "./thinking-mode-pill";
import { ContextWindowControls } from "./context-window-pill";
import { AttachmentMenuPopover } from "./attachment-menu-popover";

interface ComposerControlsProps {
  onFilesSelected: (files: FileList | null) => void;
  supportsVision?: boolean;
  settings?: ChatInferenceSettings;
  onUpdateSettings?: (newSettings: Partial<ChatInferenceSettings>) => void;
  recording: boolean;
  transcribing: boolean;
  isGenerating?: boolean;
  canSend: boolean;
  onToggleVoice: () => void;
  onStop?: () => void;
  onSend: () => void;
  messages?: Message[];
  draftText?: string;
  selectedProvider?: string;
  selectedModel?: string;
  providerModels?: ModelInfo[];
  activeSessionId?: string | null;
  onCompactSession?: () => Promise<void> | void;
  isCompacting?: boolean;
  compactStatus?: string | null;
  compactError?: string | null;
  attachmentWarning?: string | null;
}

export function ComposerControls({
  onFilesSelected,
  supportsVision = true,
  settings,
  onUpdateSettings,
  recording,
  transcribing,
  isGenerating,
  canSend,
  onToggleVoice,
  onStop,
  onSend,
  messages,
  draftText,
  selectedProvider,
  selectedModel,
  providerModels = [],
  activeSessionId,
  onCompactSession,
  isCompacting,
  compactStatus,
  compactError,
  attachmentWarning,
}: ComposerControlsProps) {
  const activeModelInfo = providerModels.find(
    (m) => m.name === selectedModel || m.id === selectedModel
  );
  const modelSupportsVision =
    activeModelInfo?.supports_vision !== undefined ? activeModelInfo.supports_vision : supportsVision;

  return (
    <div className="flex flex-col border-t border-[var(--border-subtle)]">
      {(attachmentWarning || compactStatus || compactError) && (
        <div
          className={`px-3 py-1 text-[11px] font-mono border-b border-[var(--border-subtle)] ${
            attachmentWarning || compactError
              ? "text-red-600 bg-red-50/60"
              : "text-[var(--text-secondary)] bg-[var(--bg-subtle)]"
          }`}
        >
          {attachmentWarning || compactError || compactStatus}
        </div>
      )}
      <div className="flex items-center justify-between px-3 py-2 gap-2">
        <div className="flex items-center gap-1.5 flex-wrap">
          <AttachmentMenuPopover
            supportsVision={modelSupportsVision}
            onImageFilesSelected={onFilesSelected}
            onDocFilesSelected={onFilesSelected}
          />

          {settings && onUpdateSettings && (
            <ThinkingModeControls
              settings={settings}
              onUpdateSettings={onUpdateSettings}
              modelInfo={activeModelInfo}
            />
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
            <button
              type="button"
              onClick={() => onUpdateSettings({ use_knowledge_base: !settings.use_knowledge_base })}
              className={`flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
                settings.use_knowledge_base
                  ? "bg-[var(--bg-elevated)] text-[var(--accent-warm)] border-[var(--accent-warm)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] border-transparent"
              }`}
              title={
                settings.use_knowledge_base
                  ? "Knowledge Base RAG: Active across indexed documents"
                  : "Knowledge Base RAG: Off (Click to query uploaded KB documents)"
              }
            >
              <BookOpen size={12} />
              <span>KB</span>
              {settings.use_knowledge_base && <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent-warm)]" />}
            </button>
          )}

          {settings && onUpdateSettings && (
            <button
              type="button"
              onClick={() => onUpdateSettings({ use_mcp_tools: !settings.use_mcp_tools })}
              className={`flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
                settings.use_mcp_tools
                  ? "bg-[var(--bg-elevated)] text-[var(--accent-warm)] border-[var(--accent-warm)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] border-transparent"
              }`}
              title={
                settings.use_mcp_tools
                  ? "MCP Tools: Enabled (model can call calculate, clock, workspace & web_fetch)"
                  : "MCP Tools: Off (Click to allow model to invoke Kultura MCP tools)"
              }
            >
              <Wrench size={12} />
              <span>Tools</span>
              {settings.use_mcp_tools && <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent-warm)]" />}
            </button>
          )}

          {settings && onUpdateSettings && (
            <ChatSettingsPopover settings={settings} onUpdateSettings={onUpdateSettings} />
          )}

          <ContextWindowControls
            messages={messages}
            draftText={draftText}
            selectedProvider={selectedProvider}
            selectedModel={selectedModel}
            modelInfo={activeModelInfo}
            providerModels={providerModels}
            activeSessionId={activeSessionId}
            settings={settings}
            onUpdateSettings={onUpdateSettings}
            onCompactSession={onCompactSession}
            isCompacting={isCompacting}
            isGenerating={isGenerating}
          />
        </div>

        <div className="flex items-center gap-2 shrink-0">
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
    </div>
  );
}
