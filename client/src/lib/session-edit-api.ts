import type { FileAttachment, Message } from "@/types/chat";
import { apiFetch, type RawMessageResponse } from "./api";
import { mapRawMessage } from "./session-compact-api";

export async function editPromptBranchApi(
  threadId: string,
  messageId: string,
  text: string,
  attachments?: FileAttachment[]
): Promise<Message[]> {
  const attachmentIds = attachments?.map((a) => a.imageId || a.id);
  const rows = await apiFetch<RawMessageResponse[]>(
    `/api/threads/${encodeURIComponent(threadId)}/messages/${encodeURIComponent(messageId)}`,
    {
      method: "PATCH",
      body: JSON.stringify({
        text,
        content: text,
        attachment_ids: attachmentIds,
        attachments: attachments?.map((a) => ({
          id: a.id,
          image_id: a.imageId || (a.type.startsWith("image/") ? a.id : undefined),
          name: a.name,
          size: a.size,
          type: a.type,
          image_url: a.imageUrl,
          width: a.width,
          height: a.height,
          estimated_vision_tokens: a.estimatedVisionTokens,
          data: a.data,
        })),
      }),
    }
  );
  return rows.map(mapRawMessage);
}
