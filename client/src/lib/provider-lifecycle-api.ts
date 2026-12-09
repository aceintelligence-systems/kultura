import type { ProviderLifecycleEvent } from "@/types/provider";
import { API_BASE, ApiError, ForbiddenError, UnauthorizedError, apiFetch, getAuthHeaders } from "./api";

export async function startProviderApi(providerId: string): Promise<ProviderLifecycleEvent> {
  return await apiFetch<ProviderLifecycleEvent>(
    `/api/providers/${encodeURIComponent(providerId)}/start`,
    { method: "POST" }
  );
}

export async function stopProviderApi(providerId: string): Promise<ProviderLifecycleEvent> {
  return await apiFetch<ProviderLifecycleEvent>(
    `/api/providers/${encodeURIComponent(providerId)}/stop`,
    { method: "POST" }
  );
}

export async function subscribeProviderStatusStream(
  providerId: string,
  onEvent: (event: ProviderLifecycleEvent) => void,
  signal?: AbortSignal
): Promise<void> {
  const res = await fetch(
    `${API_BASE}/api/providers/${encodeURIComponent(providerId)}/status/stream`,
    {
      method: "GET",
      headers: getAuthHeaders(),
      credentials: "include",
      signal,
    }
  );

  if (!res.ok || !res.body) {
    if (res.status === 403) throw new ForbiddenError("Forbidden");
    if (res.status === 401) throw new UnauthorizedError("Unauthorized");
    throw new ApiError(`Status stream error (${res.status})`, res.status);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const frames = buffer.split("\n\n");
    buffer = frames.pop() || "";

    for (const frame of frames) {
      const dataLine = frame.split("\n").find((l) => l.startsWith("data: "));
      if (!dataLine) continue;
      try {
        onEvent(JSON.parse(dataLine.replace("data: ", "")));
      } catch {}
    }
  }
}
