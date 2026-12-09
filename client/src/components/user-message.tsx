"use client";

import { useState } from "react";
import { Pencil, FileText } from "lucide-react";
import type { FileAttachment, Message } from "@/types/chat";
import { useAuthorization } from "@/context/authorization-context";
import { resolveAttachmentImageUrl } from "@/lib/files-api";
import { ImageLightboxModal } from "./chat/ImageLightboxModal";
import { isImageAttachment, UserMessageEditBox } from "./chat/UserMessageEditBox";

interface UserMessageProps {
  message: Message;
  isGenerating?: boolean;
  supportsVision?: boolean;
  onEditSubmit?: (
    messageId: string,
    newContent: string,
    updatedAttachments?: FileAttachment[]
  ) => void;
}

export function UserMessage({
  message,
  isGenerating = false,
  supportsVision = true,
  onEditSubmit,
}: UserMessageProps) {
  const { can } = useAuthorization();
  const canEdit = Boolean(onEditSubmit) && can("sessions:manage");
  const [editing, setEditing] = useState(false);
  const [lightboxAtt, setLightboxAtt] = useState<FileAttachment | null>(null);

  const lightboxSrc = lightboxAtt ? resolveAttachmentImageUrl(lightboxAtt) : null;

  return (
    <>
      <div className="group flex flex-col items-end px-1 gap-2">
        {!editing && message.attachments && message.attachments.length > 0 && (
          <div className="flex flex-wrap gap-2 justify-end">
            {message.attachments.map((att) => {
              const imgSrc = isImageAttachment(att) ? resolveAttachmentImageUrl(att) : null;
              return (
                <div
                  key={att.id}
                  className="rounded-lg overflow-hidden border border-[var(--border-strong)] bg-[var(--bg-surface)]"
                >
                  {imgSrc ? (
                    <button
                      type="button"
                      onClick={() => setLightboxAtt(att)}
                      aria-label={`View ${att.name} fullscreen`}
                      className="block cursor-zoom-in focus:outline-none focus:ring-2 focus:ring-[var(--accent-warm)]"
                    >
                      <img
                        src={imgSrc}
                        alt={att.name}
                        className="max-w-[200px] max-h-[140px] object-cover block"
                      />
                    </button>
                  ) : (
                    <div className="px-2.5 py-1 text-xs text-[var(--text-secondary)] flex items-center gap-1.5">
                      <FileText size={11} className="text-[var(--accent-warm)]" />
                      <span>{att.name}</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {editing ? (
          <UserMessageEditBox
            initialContent={message.content}
            initialAttachments={message.attachments || []}
            isGenerating={isGenerating}
            supportsVision={supportsVision}
            onPreviewAttachment={setLightboxAtt}
            onCancel={() => setEditing(false)}
            onSave={(newContent, updatedAttachments) => {
              setEditing(false);
              onEditSubmit?.(message.id, newContent, updatedAttachments);
            }}
          />
        ) : (
          <div className="flex items-center gap-2 max-w-full justify-end">
            {canEdit && !isGenerating && (
              <button
                type="button"
                onClick={() => setEditing(true)}
                aria-label="Edit prompt"
                title="Edit prompt and regenerate"
                className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1.5 rounded-full text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition cursor-pointer"
              >
                <Pencil size={12} />
              </button>
            )}
            <div
              className="max-w-lg rounded-2xl rounded-tr-sm px-4 py-2.5 text-[15px] border border-[var(--border-subtle)]"
              style={{
                backgroundColor: "var(--bg-elevated)",
                color: "var(--text-primary)",
                lineHeight: 1.6,
              }}
            >
              {message.content}
            </div>
          </div>
        )}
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
