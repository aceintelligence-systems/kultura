"use client";

import React, { useState, useRef, useEffect } from "react";
import { Plus, Image as ImageIcon, FileText } from "lucide-react";

interface AttachmentMenuPopoverProps {
  supportsVision: boolean;
  onImageFilesSelected: (files: FileList | null) => void;
  onDocFilesSelected: (files: FileList | null) => void;
}

export function AttachmentMenuPopover({
  supportsVision,
  onImageFilesSelected,
  onDocFilesSelected,
}: AttachmentMenuPopoverProps) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const docInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    function onDocClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [open]);

  return (
    <div className="relative inline-block" ref={menuRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Open attachment menu"
        title="Attach image or upload document for RAG"
        className={`p-1 rounded-md shrink-0 transition cursor-pointer ${
          open
            ? "bg-[var(--bg-elevated)] text-[var(--text-primary)]"
            : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
        }`}
      >
        <Plus size={15} />
      </button>

      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          onImageFilesSelected(e.target.files);
          e.target.value = "";
          setOpen(false);
        }}
      />
      <input
        ref={docInputRef}
        type="file"
        accept=".pdf,.json,.docx,.txt,.md,.markdown,.csv"
        multiple
        className="hidden"
        onChange={(e) => {
          onDocFilesSelected(e.target.files);
          e.target.value = "";
          setOpen(false);
        }}
      />

      {open && (
        <div
          className="absolute bottom-full left-0 mb-2 w-56 rounded-xl border p-1.5 z-50 flex flex-col gap-0.5 shadow-sm"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-subtle)",
            color: "var(--text-primary)",
          }}
        >
          <button
            type="button"
            disabled={!supportsVision}
            onClick={() => supportsVision && imageInputRef.current?.click()}
            title={
              supportsVision
                ? "Attach image for vision inference"
                : "Current model does not support image inputs"
            }
            className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs text-left transition ${
              supportsVision
                ? "hover:bg-[var(--bg-elevated)] text-[var(--text-primary)] cursor-pointer"
                : "opacity-45 text-[var(--text-muted)] cursor-not-allowed"
            }`}
          >
            <span className="flex items-center gap-2">
              <ImageIcon size={13} className="text-[var(--accent-warm)] shrink-0" />
              <span>Upload Image</span>
            </span>
            {!supportsVision && (
              <span className="text-[9px] font-mono text-[var(--text-muted)]">Text only</span>
            )}
          </button>

          <button
            type="button"
            onClick={() => docInputRef.current?.click()}
            className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs text-left hover:bg-[var(--bg-elevated)] text-[var(--text-primary)] transition cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <FileText size={13} className="text-[var(--accent-warm)] shrink-0" />
              <span>Upload File</span>
            </span>
            <span className="text-[9px] font-mono text-[var(--text-muted)]">PDF · DOCX · JSON</span>
          </button>
        </div>
      )}
    </div>
  );
}
