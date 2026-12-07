"use client";

import { FileText, X } from "lucide-react";
import type { FileAttachment } from "@/types/chat";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function ComposerAttachments({
  attachments,
  onRemoveFile,
}: {
  attachments: FileAttachment[];
  onRemoveFile: (id: string) => void;
}) {
  if (attachments.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-2 px-3 pt-3">
      {attachments.map((a) => (
        <div
          key={a.id}
          className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs border bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-primary)]"
        >
          {a.data && a.type.startsWith("image/") ? (
            <img src={a.data} alt={a.name} className="w-4 h-4 object-cover rounded" />
          ) : (
            <FileText size={11} className="text-[var(--accent-warm)]" />
          )}
          <span className="max-w-[120px] truncate">{a.name}</span>
          <span className="font-mono text-[var(--text-muted)]">{formatBytes(a.size)}</span>
          <button
            onClick={() => onRemoveFile(a.id)}
            className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            aria-label={`Remove ${a.name}`}
          >
            <X size={10} />
          </button>
        </div>
      ))}
    </div>
  );
}
