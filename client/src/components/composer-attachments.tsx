"use client";

import { useState } from "react";
import { FileText, X, Loader2, AlertCircle } from "lucide-react";
import type { FileAttachment } from "@/types/chat";
import { resolveAttachmentImageUrl } from "@/lib/files-api";
import { ImageLightboxModal } from "./chat/ImageLightboxModal";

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
  const [lightboxAtt, setLightboxAtt] = useState<FileAttachment | null>(null);

  if (attachments.length === 0) return null;

  const lightboxSrc = lightboxAtt ? resolveAttachmentImageUrl(lightboxAtt) : null;

  return (
    <>
      <div className="flex flex-wrap gap-2 px-3 pt-3">
        {attachments.map((a) => {
          const imgSrc = a.type.startsWith("image/") ? resolveAttachmentImageUrl(a) : null;
          return (
            <div
              key={a.id}
              title={a.errorMessage || a.name}
              className={`flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs border ${
                a.status === "failed"
                  ? "bg-red-50/70 border-red-200 text-red-700"
                  : "bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-primary)]"
              }`}
            >
              {imgSrc ? (
                <button
                  type="button"
                  onClick={() => setLightboxAtt(a)}
                  aria-label={`Zoom ${a.name}`}
                  className="shrink-0 cursor-zoom-in rounded overflow-hidden focus:outline-none focus:ring-1 focus:ring-[var(--accent-warm)]"
                >
                  <img src={imgSrc} alt={a.name} className="w-5 h-5 object-cover rounded" />
                </button>
              ) : a.status === "uploading" ? (
                <Loader2 size={11} className="animate-spin text-[var(--accent-warm)]" />
              ) : a.status === "failed" ? (
                <AlertCircle size={11} className="text-red-500" />
              ) : (
                <FileText size={11} className="text-[var(--accent-warm)]" />
              )}
              <span className="max-w-[130px] truncate">{a.name}</span>
              <span className="font-mono text-[10px] text-[var(--text-muted)]">
                {a.status === "uploading"
                  ? a.type.startsWith("image/")
                    ? "processing..."
                    : "indexing..."
                  : a.status === "ready" && a.chunkCount
                    ? `${a.chunkCount} chunks`
                    : formatBytes(a.size)}
              </span>
              <button
                type="button"
                onClick={() => onRemoveFile(a.id)}
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                aria-label={`Remove ${a.name}`}
              >
                <X size={10} />
              </button>
            </div>
          );
        })}
      </div>

      <ImageLightboxModal
        src={lightboxSrc}
        downloadUrl={lightboxAtt ? resolveAttachmentImageUrl(lightboxAtt) : null}
        filename={lightboxAtt?.name || "image"}
        width={lightboxAtt?.width}
        height={lightboxAtt?.height}
        onClose={() => setLightboxAtt(null)}
      />
    </>
  );
}
