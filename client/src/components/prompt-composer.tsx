"use client";

import { useRef, useState, useEffect } from "react";
import type { FileAttachment, ChatInferenceSettings } from "@/types/chat";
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
  selectedModel?: string;
  settings?: ChatInferenceSettings;
  onUpdateSettings?: (newSettings: Partial<ChatInferenceSettings>) => void;
}

export function PromptComposer({
  onSend,
  onStop,
  onAddFile,
  onRemoveFile,
  attachments,
  disabled,
  isGenerating,
  isModelReady: _isModelReady = true,
  selectedModel,
  settings,
  onUpdateSettings,
}: PromptComposerProps) {
  const [text, setText] = useState("");
  const [dragging, setDragging] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);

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
    if (!text.trim() || disabled || isGenerating) return;
    onSend(text.trim());
    setText("");
    if (textRef.current) textRef.current.style.height = "auto";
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
    const MAX_SIZE = 10 * 1024 * 1024;
    Array.from(files).forEach((f) => {
      if (f.size > MAX_SIZE) {
        alert(`File "${f.name}" exceeds the 10MB limit.`);
        return;
      }
      onAddFile(f);
    });
    if (fileRef.current) fileRef.current.value = "";
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragging(false);
    handleFiles(e.dataTransfer.files);
  }

  function autoResize(e: React.ChangeEvent<HTMLTextAreaElement>) {
    setText(e.target.value);
    e.target.style.height = "auto";
    e.target.style.height = `${Math.min(e.target.scrollHeight, 180)}px`;
  }

  const canSend = !!text.trim() && !disabled && !isGenerating;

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
      <ComposerAttachments attachments={attachments} onRemoveFile={onRemoveFile} />

      <div className="flex items-center gap-2 px-3.5 pt-3 pb-1.5">
        <textarea
          ref={textRef}
          value={text}
          onChange={autoResize}
          onKeyDown={handleKey}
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
        fileRef={fileRef}
        onFilesSelected={handleFiles}
        settings={settings}
        onUpdateSettings={onUpdateSettings}
        recording={recording}
        transcribing={transcribing}
        isGenerating={isGenerating}
        canSend={canSend}
        onToggleVoice={toggleVoiceRecording}
        onStop={onStop}
        onSend={handleSend}
      />
    </div>
  );
}
