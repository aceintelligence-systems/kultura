"use client";

import { useState, useCallback } from "react";
import type { CompactSessionResult, Message } from "@/types/chat";
import { compactSessionApi } from "@/lib/session-compact-api";

export function useSessionCompact({
  activeSessionId,
  selectedProvider,
  selectedModel,
  messages,
  loadMessages,
}: {
  activeSessionId: string | null;
  selectedProvider: string;
  selectedModel: string;
  messages: Message[];
  loadMessages: (msgs: Message[]) => void;
}) {
  const [isCompacting, setIsCompacting] = useState(false);
  const [compactStatus, setCompactStatus] = useState<string | null>(null);
  const [compactError, setCompactError] = useState<string | null>(null);

  const compactSession = useCallback(async () => {
    if (!activeSessionId || messages.length < 2 || isCompacting) return;
    setIsCompacting(true);
    setCompactError(null);
    setCompactStatus(null);
    try {
      const res: CompactSessionResult = await compactSessionApi(activeSessionId, {
        provider: selectedProvider,
        model: selectedModel,
        keepRecent: 2,
      });
      loadMessages(res.messages);
      const label =
        res.saved_tokens > 0
          ? `Compacted (${res.method}) · saved ~${res.saved_tokens.toLocaleString()} tok`
          : `Compacted ${res.before_messages} → ${res.after_messages} msgs`;
      setCompactStatus(label);
      setTimeout(() => setCompactStatus(null), 4000);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to compact session";
      setCompactError(msg);
      setTimeout(() => setCompactError(null), 4500);
    } finally {
      setIsCompacting(false);
    }
  }, [activeSessionId, selectedProvider, selectedModel, messages.length, isCompacting, loadMessages]);

  return {
    isCompacting,
    compactStatus,
    compactError,
    compactSession,
  };
}
