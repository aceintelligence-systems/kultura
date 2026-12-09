import { API_BASE, apiFetch } from "./api";

export interface UploadedFileResult {
  file_id: string;
  id: string;
  user_id: string;
  session_id?: string | null;
  filename: string;
  status: "processing" | "ready" | "failed";
  char_count: number;
  chunk_count: number;
  parser_used: string;
  created_at?: string | null;
}

export interface UploadedImageResult {
  image_id: string;
  id: string;
  filename: string;
  name: string;
  type: string;
  size: number;
  width: number;
  height: number;
  display_width: number;
  display_height: number;
  estimated_vision_tokens: number;
  image_url: string;
  inference_data_url: string;
}

export function resolveAttachmentImageUrl(att: {
  data?: string;
  imageUrl?: string;
  image_url?: string;
}): string | null {
  if (att.data && (att.data.startsWith("data:") || att.data.startsWith("http"))) {
    return att.data;
  }
  const rel = att.imageUrl || att.image_url;
  if (!rel) return att.data || null;
  if (rel.startsWith("http") || rel.startsWith("data:")) return rel;
  return `${API_BASE}${rel.startsWith("/") ? "" : "/"}${rel}`;
}

export async function uploadChatFileApi(
  file: File,
  sessionId?: string | null
): Promise<UploadedFileResult> {
  const formData = new FormData();
  formData.append("file", file);
  if (sessionId) {
    formData.append("session_id", sessionId);
  }
  return await apiFetch<UploadedFileResult>("/api/files/upload", {
    method: "POST",
    body: formData,
  });
}

export async function uploadChatImageApi(file: File): Promise<UploadedImageResult> {
  const formData = new FormData();
  formData.append("file", file);
  return await apiFetch<UploadedImageResult>("/api/files/upload/image", {
    method: "POST",
    body: formData,
  });
}

export async function deleteUploadedFileApi(fileId: string): Promise<void> {
  await apiFetch(`/api/files/${encodeURIComponent(fileId)}`, {
    method: "DELETE",
  });
}
