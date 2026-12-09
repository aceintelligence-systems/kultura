"use client";

import { useRef, useState } from "react";
import { FileText, Loader2, Plus, X } from "lucide-react";
import type { FileAttachment } from "@/types/chat";
import { resolveAttachmentImageUrl, uploadChatImageApi } from "@/lib/files-api";

export function isImageAttachment(att: FileAttachment): boolean {
  const mime = (att.type || "").toLowerCase();
  return (
    mime.startsWith("image/") ||
    Boolean(att.imageId || att.imageUrl || (att as { image_url?: string }).image_url)
  );
}

interface UserMessageEditBoxProps {
  initialContent: string;
  initialAttachments: FileAttachment[];
  isGenerating: boolean;
  supportsVision: boolean;
  onPreviewAttachment: (att: FileAttachment) => void;
  onCancel: () => void;
  onSave: (newContent: string, updatedAttachments: FileAttachment[]) => void;
}

export function UserMessageEditBox({
  initialContent,
  initialAttachments,
  isGenerating,
  supportsVision,
  onPreviewAttachment,
  onCancel,
  onSave,
}: UserMessageEditBoxProps) {
  const [draft, setDraft] = useState(initialContent);
  const [editAttachments, setEditAttachments] = useState<FileAttachment[]>(initialAttachments);
  const [editNotice, setEditNotice] = useState<string | null>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);

  const hasUploading = editAttachments.some((a) => a.status === "uploading");

  function handleSubmit() {
    const trimmed = draft.trim();
    if ((!trimmed && editAttachments.length === 0) || isGenerating || hasUploading) return;
    onSave(trimmed, editAttachments);
  }

  async function handleAddImages(files: FileList | null) {
    if (!files) return;
    if (!supportsVision) {
      setEditNotice("Current model does not support image inputs");
      return;
    }
    const selected = Array.from(files).filter((f) => f.type.startsWith("image/"));
    if (selected.length === 0) return;

    const currentImages = editAttachments.filter(isImageAttachment).length;
    const remainingSlots = Math.max(0, 4 - currentImages);
    if (remainingSlots === 0) {
      setEditNotice("Maximum 4 images per message allowed.");
      return;
    }

    setEditNotice(
      selected.length > remainingSlots ? "Limit reached: maximum 4 images per message." : null
    );
    for (const file of selected.slice(0, remainingSlots)) {
      if (file.size > 10 * 1024 * 1024) {
        setEditNotice(`"${file.name}" exceeds 10 MB limit.`);
        continue;
      }
      const tempId = crypto.randomUUID();
      const previewUrl = URL.createObjectURL(file);
      setEditAttachments((prev) => [
        ...prev,
        {
          id: tempId,
          name: file.name,
          size: file.size,
          type: file.type || "image/png",
          data: previewUrl,
          status: "uploading",
        },
      ]);
      try {
        const res = await uploadChatImageApi(file);
        setEditAttachments((prev) =>
          prev.map((a) =>
            a.id === tempId
              ? {
                  ...a,
                  id: res.image_id,
                  imageId: res.image_id,
                  name: res.filename,
                  size: res.size,
                  type: res.type,
                  width: res.width,
                  height: res.height,
                  estimatedVisionTokens: res.estimated_vision_tokens,
                  imageUrl: res.image_url,
                  data: res.inference_data_url,
                  status: "ready",
                }
              : a
          )
        );
      } catch (err: unknown) {
        setEditAttachments((prev) => prev.filter((a) => a.id !== tempId));
        setEditNotice(err instanceof Error ? err.message : "Image upload failed");
      } finally {
        URL.revokeObjectURL(previewUrl);
      }
    }
  }

  return (
    <div className="w-full max-w-lg rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3 flex flex-col gap-2.5">
      {editAttachments.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {editAttachments.map((att) => {
            const imgSrc = isImageAttachment(att) ? resolveAttachmentImageUrl(att) : null;
            return (
              <div
                key={att.id}
                className="relative rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] overflow-hidden"
              >
                {imgSrc ? (
                  <button
                    type="button"
                    onClick={() => onPreviewAttachment(att)}
                    className="block cursor-zoom-in"
                    aria-label={`Preview ${att.name}`}
                  >
                    <img src={imgSrc} alt={att.name} className="w-16 h-16 object-cover block" />
                  </button>
                ) : (
                  <div className="px-2.5 py-2 text-xs text-[var(--text-secondary)] flex items-center gap-1.5">
                    <FileText size={12} className="text-[var(--accent-warm)]" />
                    <span className="max-w-[110px] truncate">{att.name}</span>
                  </div>
                )}
                {att.status === "uploading" && (
                  <div className="absolute inset-0 bg-black/45 flex items-center justify-center">
                    <Loader2 size={14} className="animate-spin text-white" />
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setEditAttachments((prev) => prev.filter((a) => a.id !== att.id));
                    setEditNotice(null);
                  }}
                  aria-label={`Remove ${att.name}`}
                  title={`Remove ${att.name}`}
                  className="absolute top-1 right-1 w-5 h-5 rounded-full bg-[#1C1C1C]/85 text-[#F9F8F6] hover:bg-[#C85A32] flex items-center justify-center shadow cursor-pointer transition-colors"
                >
                  <X size={11} />
                </button>
              </div>
            );
          })}
        </div>
      )}

      <textarea
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        rows={3}
        autoFocus
        onKeyDown={(e) => {
          if (e.key === "Escape") onCancel();
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) handleSubmit();
        }}
        className="w-full resize-y bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-xl p-2.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent-warm)]"
      />

      {editNotice && <p className="text-[11px] text-[#C85A32] font-medium">{editNotice}</p>}

      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <input
            ref={imageInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            multiple
            className="hidden"
            onChange={(e) => {
              void handleAddImages(e.target.files);
              e.target.value = "";
            }}
          />
          {supportsVision ? (
            <button
              type="button"
              onClick={() => imageInputRef.current?.click()}
              disabled={editAttachments.filter(isImageAttachment).length >= 4}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs border border-[var(--border-strong)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] disabled:opacity-45 cursor-pointer"
            >
              <Plus size={12} />
              <span>Add Image</span>
            </button>
          ) : (
            <span className="text-[11px] text-[var(--text-muted)]">
              Text-only model (image upload unavailable)
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-3 py-1 rounded-full text-xs border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={(!draft.trim() && editAttachments.length === 0) || isGenerating || hasUploading}
            className="px-3.5 py-1 rounded-full text-xs font-medium bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] hover:opacity-90 disabled:opacity-45 cursor-pointer"
          >
            Save &amp; Submit
          </button>
        </div>
      </div>
    </div>
  );
}
