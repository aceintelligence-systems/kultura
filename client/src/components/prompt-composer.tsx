"use client";

import { useRef, useState, useEffect } from "react";
import { AlertCircle, Loader2, Play, X } from "lucide-react";
import type { FileAttachment, ChatInferenceSettings, Message } from "@/types/chat";
import type { ModelInfo } from "@/types/provider";
import { useInferenceSelection } from "@/context/inference-context";
import { useVoiceRecorder } from "@/hooks/use-voice-recorder";
import { ComposerAttachments } from "./composer-attachments";
import { ComposerControls } from "./composer-controls";

interface PromptComposerProps {
  onSend: (content: string) => void;
  onStop?: () => void;
  onAddFile: (file: File) => void;
  onRemoveFile: (id: string) => void;
  attachments: FileAttachment[];
  disabled?: boolean;
  isGenerating?: boolean;
  isModelReady?: boolean;
  selectedProvider?: string;
  selectedModel?: string;
  providerModels?: ModelInfo[];
  messages?: Message[];
  activeSessionId?: string | null;
  onCompactSession?: () => Promise<void> | void;
  isCompacting?: boolean;
  compactStatus?: string | null;
  compactError?: string | null;
  settings?: ChatInferenceSettings;
  onUpdateSettings?: (newSettings: Partial<ChatInferenceSettings>) => void;
}

export function PromptComposer({
  onSend,
  onStop,
  onAddFile,
  onRemoveFile,
  attachments,
  disabled: _disabled,
  isGenerating,
  isModelReady: _isModelReady = true,
  selectedProvider,
  selectedModel,
  providerModels,
  messages,
  activeSessionId,
  onCompactSession,
  isCompacting,
  compactStatus,
  compactError,
  settings,
  onUpdateSettings,
}: PromptComposerProps) {
  const [text, setText] = useState("");
  const [dragging, setDragging] = useState(false);
  const [attachmentWarning, setAttachmentWarning] = useState<string | null>(null);
  const [readinessBanner, setReadinessBanner] = useState<string | null>(null);
  const [queuedPrompt, setQueuedPrompt] = useState<string | null>(null);
  const [bootingAndLoading, setBootingAndLoading] = useState(false);
  const textRef = useRef<HTMLTextAreaElement>(null);

  const { isProviderOnline, isVramModelLoaded, triggerEnsureReady } = useInferenceSelection();

  const activeModelInfo = providerModels?.find(
    (m) => m.name === selectedModel || m.id === selectedModel
  );
  const supportsVision = activeModelInfo?.supports_vision !== false;
  const isBaseModel = activeModelInfo?.is_base_model === true;
  const hasNoChatTemplate = activeModelInfo?.has_chat_template === false;

  useEffect(() => {
    if (isProviderOnline && isVramModelLoaded && selectedModel) {
      setReadinessBanner(null);
    }
  }, [isProviderOnline, isVramModelLoaded, selectedModel]);

  function showWarning(msg: string) {
    setAttachmentWarning(msg);
    setTimeout(() => setAttachmentWarning((prev) => (prev === msg ? null : prev)), 4000);
  }

  const { recording, transcribing, toggleVoiceRecording } = useVoiceRecorder((transcribed) => {
    setText((prev) => (prev ? `${prev} ${transcribed}` : transcribed));
  });

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && isGenerating && onStop) {
        e.preventDefault();
        onStop();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isGenerating, onStop]);

  function handleSend() {
    const trimmed = text.trim();
    if (!trimmed || isGenerating) return;
    if (!isProviderOnline || !isVramModelLoaded || !selectedModel) {
      setQueuedPrompt(trimmed);
      setReadinessBanner(
        !isProviderOnline
          ? `${selectedProvider || "Provider"} is offline. Start provider and load a model to chat.`
          : `No model is loaded in VRAM. Load ${selectedModel || "a model"} before sending.`
      );
      return;
    }
    setReadinessBanner(null);
    setQueuedPrompt(null);
    onSend(trimmed);
    setText("");
    if (textRef.current) textRef.current.style.height = "auto";
  }

  async function handleStartProviderAndLoad() {
    setBootingAndLoading(true);
    const ok = await triggerEnsureReady();
    setBootingAndLoading(false);
    if (ok) {
      setReadinessBanner(null);
      const pending = queuedPrompt || text.trim();
      setQueuedPrompt(null);
      if (pending) {
        onSend(pending);
        setText("");
        if (textRef.current) textRef.current.style.height = "auto";
      }
    } else {
      setReadinessBanner(
        `Could not start ${selectedProvider || "provider"} / load model automatically. Check provider toggles above.`
      );
    }
  }

  function handleKey(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  function handleFiles(files: FileList | null) {
    if (!files) return;
    const MAX_SIZE = 25 * 1024 * 1024;
    let imgCount = attachments.filter(
      (a) => a.type.startsWith("image/") || Boolean(a.imageId)
    ).length;

    Array.from(files).forEach((f) => {
      const isImage = f.type.startsWith("image/");
      if (isImage && !supportsVision) {
        showWarning("Current model does not support image inputs");
        return;
      }
      if (isImage) {
        if (imgCount >= 4) {
          showWarning("Maximum 4 images per message allowed.");
          return;
        }
        imgCount += 1;
      }
      if (f.size > (isImage ? 10 * 1024 * 1024 : MAX_SIZE)) {
        showWarning(`File "${f.name}" exceeds the ${isImage ? "10MB" : "25MB"} limit.`);
        return;
      }
      onAddFile(f);
    });
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragging(false);
    handleFiles(e.dataTransfer.files);
  }

  function handlePaste(e: React.ClipboardEvent<HTMLTextAreaElement>) {
    const pastedFiles = e.clipboardData?.files;
    if (pastedFiles && pastedFiles.length > 0) {
      const hasImage = Array.from(pastedFiles).some((f) => f.type.startsWith("image/"));
      if (hasImage && !supportsVision) {
        e.preventDefault();
        showWarning("Current model does not support image inputs");
        return;
      }
      handleFiles(pastedFiles);
    }
  }

  function autoResize(e: React.ChangeEvent<HTMLTextAreaElement>) {
    setText(e.target.value);
    e.target.style.height = "auto";
    e.target.style.height = `${Math.min(e.target.scrollHeight, 180)}px`;
  }

  const hasUploadingAttachment = attachments.some((a) => a.status === "uploading");
  const canSend = !!text.trim() && !isGenerating && !hasUploadingAttachment;

  return (
    <div
      className="rounded-xl transition-colors flex flex-col border"
      style={{
        backgroundColor: dragging ? "var(--bg-elevated)" : "var(--bg-surface)",
        borderColor: dragging ? "var(--accent-warm)" : "var(--border-strong)",
      }}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
    >
      {readinessBanner && (
        <div
          role="alert"
          className="mx-3 mt-3 px-3 py-2 rounded-lg bg-[#F9F8F6] border border-[#E6E4DF] flex items-center justify-between gap-2 text-xs text-[#1C1C1C]"
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle size={14} className="text-[#C85A32] shrink-0" />
            <span className="truncate">{readinessBanner}</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleStartProviderAndLoad}
              disabled={bootingAndLoading}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#1C1C1C] text-[#F9F8F6] text-[11px] font-medium hover:opacity-90 disabled:opacity-60 cursor-pointer"
            >
              {bootingAndLoading ? <Loader2 size={11} className="animate-spin" /> : <Play size={10} />}
              <span>{bootingAndLoading ? "Starting..." : "Start Provider & Load Model"}</span>
            </button>
            <button
              type="button"
              onClick={() => { setReadinessBanner(null); setQueuedPrompt(null); }}
              aria-label="Dismiss readiness warning"
              className="p-1 text-[#6B6B6B] hover:text-[#1C1C1C] cursor-pointer"
            >
              <X size={12} />
            </button>
          </div>
        </div>
      )}

      {isBaseModel && (
        <div
          role="alert"
          className="mx-3 mt-3 px-3 py-2 rounded-lg bg-[#FBF3E4] border border-[#D96B43] flex items-center justify-between gap-2 text-xs text-[#1C1C1C]"
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle size={14} className="text-[#C85A32] shrink-0" />
            <span className="truncate font-medium">Base model detected ({selectedModel})</span>
            <span className="text-[#6B6B6B]">· no chat template — instruction following and RAG citations may be unreliable</span>
          </div>
          <button
            type="button"
            onClick={() => {
              // Dismiss by setting a flag in localStorage or just hide for session
            }}
            aria-label="Dismiss base model warning"
            className="p-1 text-[#6B6B6B] hover:text-[#C85A32] cursor-pointer"
          >
            <X size={12} />
          </button>
        </div>
      )}

      {hasNoChatTemplate && !isBaseModel && (
        <div
          role="alert"
          className="mx-3 mt-3 px-3 py-2 rounded-lg bg-[#FBF3E4] border border-[#D96B43] flex items-center justify-between gap-2 text-xs text-[#1C1C1C]"
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle size={14} className="text-[#C85A32] shrink-0" />
            <span className="truncate font-medium">No chat template detected</span>
            <span className="text-[#6B6B6B]">· the model may echo prompts or ignore instructions</span>
          </div>
          <button
            type="button"
            onClick={() => {}}
            aria-label="Dismiss template warning"
            className="p-1 text-[#6B6B6B] hover:text-[#C85A32] cursor-pointer"
          >
            <X size={12} />
          </button>
        </div>
      )}

      <ComposerAttachments attachments={attachments} onRemoveFile={onRemoveFile} />

      <div className="flex items-center gap-2 px-3.5 pt-3 pb-1.5">
        <textarea
          ref={textRef}
          value={text}
          onChange={autoResize}
          onKeyDown={handleKey}
          onPaste={handlePaste}
          placeholder={
            isGenerating
              ? "Generating response... (Press Esc or click Stop to abort)"
              : selectedModel
              ? `Ask Kultura anything (${selectedModel})...`
              : "Ask Kultura anything..."
          }
          rows={1}
          className="flex-1 resize-none bg-transparent outline-none text-[15px] leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
          style={{ caretColor: "var(--accent-warm)", minHeight: 28 }}
        />
      </div>

      <ComposerControls
        onFilesSelected={handleFiles}
        supportsVision={supportsVision}
        settings={settings}
        onUpdateSettings={onUpdateSettings}
        recording={recording}
        transcribing={transcribing}
        isGenerating={isGenerating}
        canSend={canSend}
        onToggleVoice={toggleVoiceRecording}
        onStop={onStop}
        onSend={handleSend}
        messages={messages}
        draftText={text}
        selectedProvider={selectedProvider}
        selectedModel={selectedModel}
        providerModels={providerModels}
        activeSessionId={activeSessionId}
        onCompactSession={onCompactSession}
        isCompacting={isCompacting}
        compactStatus={compactStatus}
        compactError={compactError}
        attachmentWarning={attachmentWarning}
      />
    </div>
  );
}
