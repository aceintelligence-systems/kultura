"use client";

import { useState, useCallback, useRef, useEffect } from "react";
import type { Message, FileAttachment, ChatInferenceSettings } from "@/types/chat";
import { deleteMessageApi, getAuthHeaders } from "@/lib/api";
import { uploadChatFileApi, uploadChatImageApi, deleteUploadedFileApi } from "@/lib/files-api";

const API_BASE = process.env.NEXT_PUBLIC_SERVER_URL || "http://localhost:8000";

export const DEFAULT_INFERENCE_SETTINGS: ChatInferenceSettings = {
  system_prompt: "",
  enable_thinking: false,
  think_level: "fast",
  reasoning_budget: 0,
  temperature: 0.7,
  repeat_penalty: 1.1,
  max_tokens: 2048,
  web_search: false,
  use_knowledge_base: false,
  use_mcp_tools: false,
};

interface UseChatOptions {
  sessionId?: string | null;
  initialMessages?: Message[];
  onMessagesChange?: (messages: Message[]) => void;
  selectedProvider?: string;
  selectedModel?: string;
  onSessionCreated?: (newSessionId: string) => void;
  onModelResolved?: (info: { provider?: string; model?: string; fromModel?: string }) => void;
}

export function useChat({
  sessionId,
  initialMessages = [],
  onMessagesChange,
  selectedProvider = "ollama",
  selectedModel = "qwen3.5:4b",
  onSessionCreated,
  onModelResolved,
}: UseChatOptions = {}) {
  const [messages, setMessages] = useState<Message[]>(initialMessages);
  const [attachments, setAttachments] = useState<FileAttachment[]>([]);
  const [isActive, setIsActive] = useState(initialMessages.length > 0);
  const [isGenerating, setIsGenerating] = useState(false);
  const isGeneratingRef = useRef(false);
  const [settings, setSettings] = useState<ChatInferenceSettings>(() => {
    if (typeof window !== "undefined") {
      try {
        const stored = localStorage.getItem("kultura_inference_settings");
        if (stored) {
          return { ...DEFAULT_INFERENCE_SETTINGS, ...JSON.parse(stored) };
        }
      } catch {}
    }
    return DEFAULT_INFERENCE_SETTINGS;
  });
  const abortControllerRef = useRef<AbortController | null>(null);
  const lastSentRef = useRef<{ content: string; clientMsgId: string } | null>(null);

  // Unmount cleanup to abort active streams and prevent state updates on unmounted component
  useEffect(() => {
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
      }
      isGeneratingRef.current = false;
    };
  }, []);

  const updateMessages = useCallback(
    (updater: (prev: Message[]) => Message[]) => {
      setMessages((prev) => {
        const next = updater(prev);
        onMessagesChange?.(next);
        return next;
      });
    },
    [onMessagesChange]
  );

  const updateSettings = useCallback((newSettings: Partial<ChatInferenceSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...newSettings };
      if (typeof window !== "undefined") {
        try {
          localStorage.setItem("kultura_inference_settings", JSON.stringify(next));
        } catch {}
      }
      return next;
    });
  }, []);

  const stopGenerating = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    isGeneratingRef.current = false;
    setIsGenerating(false);
    updateMessages((prev) =>
      prev.map((m) =>
        m.isStreaming
          ? {
              ...m,
              isStreaming: false,
              isThinking: false,
              isSearching: false,
              content: m.content ? m.content : "*[Generation stopped]*",
            }
          : m
      )
    );
  }, [updateMessages]);

  const attachmentsRef = useRef<FileAttachment[]>(attachments);
  attachmentsRef.current = attachments;

  const addAttachment = useCallback(
    (file: File) => {
      const isImage = file.type.startsWith("image/");
      const maxBytes = isImage ? 10 * 1024 * 1024 : 25 * 1024 * 1024;
      if (file.size > maxBytes) {
        return;
      }

      if (isImage) {
        const currentImages = attachmentsRef.current.filter(
          (a) => a.type.startsWith("image/") || Boolean(a.imageId)
        ).length;
        if (currentImages >= 4) {
          return;
        }
      }

      const localId = crypto.randomUUID();
      if (isImage) {
        const previewUrl = URL.createObjectURL(file);
        setAttachments((prev) => [
          ...prev,
          {
            id: localId,
            name: file.name,
            size: file.size,
            type: file.type || "image/png",
            data: previewUrl,
            status: "uploading",
          },
        ]);

        uploadChatImageApi(file)
          .then((res) => {
            setAttachments((prev) =>
              prev.map((a) =>
                a.id === localId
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
          })
          .catch((err: unknown) => {
            const msg = err instanceof Error ? err.message : "Image processing failed";
            setAttachments((prev) =>
              prev.map((a) => (a.id === localId ? { ...a, status: "failed", errorMessage: msg } : a))
            );
          })
          .finally(() => {
            URL.revokeObjectURL(previewUrl);
          });
        return;
      }

      setAttachments((prev) => [
        ...prev,
        {
          id: localId,
          name: file.name,
          size: file.size,
          type: file.type || "application/octet-stream",
          status: "uploading",
        },
      ]);

      uploadChatFileApi(file, sessionId)
        .then((res) => {
          setAttachments((prev) =>
            prev.map((a) =>
              a.id === localId
                ? { ...a, fileId: res.file_id, status: "ready", chunkCount: res.chunk_count }
                : a
            )
          );
        })
        .catch((err: unknown) => {
          const msg = err instanceof Error ? err.message : "Upload failed";
          setAttachments((prev) =>
            prev.map((a) => (a.id === localId ? { ...a, status: "failed", errorMessage: msg } : a))
          );
        });
    },
    [sessionId]
  );

  const removeAttachment = useCallback((id: string) => {
    setAttachments((prev) => {
      const target = prev.find((a) => a.id === id);
      if (target?.fileId) {
        void deleteUploadedFileApi(target.fileId).catch(() => {});
      }
      return prev.filter((a) => a.id !== id);
    });
  }, []);


  const streamAssistantResponse = useCallback(
    async (
      historyMsgs: Message[],
      assistantId: string,
      opts: {
        attachedFileIds?: string[];
        regenerateFromExisting?: boolean;
        clientMsgId?: string;
        clientUserMsgId?: string;
      } = {}
    ) => {
      let activeAssistantId = assistantId;
      try {
        abortControllerRef.current = new AbortController();
        const clientMsgId = opts.clientMsgId || crypto.randomUUID();
        const resolvedThinkLevel =
          settings.think_level ||
          (!settings.enable_thinking || settings.reasoning_budget === 0
            ? "fast"
            : (settings.reasoning_budget ?? 1024) <= 512
              ? "low"
              : (settings.reasoning_budget ?? 1024) <= 1024
                ? "medium"
                : "high");
        const payload = {
          session_id: sessionId || undefined,
          provider: selectedProvider,
          model: selectedModel,
          system_prompt: settings.system_prompt?.trim() || undefined,
          enable_thinking: settings.enable_thinking && resolvedThinkLevel !== "fast",
          think_level: resolvedThinkLevel,
          reasoning_budget:
            settings.enable_thinking && resolvedThinkLevel !== "fast"
              ? (settings.reasoning_budget ?? null)
              : 0,
          temperature: settings.temperature,
          repeat_penalty: settings.repeat_penalty,
          max_tokens: settings.max_tokens,
          num_ctx: settings.num_ctx ?? undefined,
          web_search: settings.web_search ?? false,
          use_knowledge_base: settings.use_knowledge_base ?? false,
          use_mcp_tools: settings.use_mcp_tools ?? false,
          attached_file_ids: opts.attachedFileIds?.length ? opts.attachedFileIds : undefined,
          regenerate_from_existing: opts.regenerateFromExisting ?? false,
          client_msg_id: clientMsgId,
          messages: historyMsgs.map((m) => ({
            role: m.role,
            content: m.content,
            attachments: m.attachments?.map((a) => ({
              id: a.id,
              image_id: a.imageId || (a as { image_id?: string }).image_id,
              name: a.name,
              size: a.size,
              type: a.type,
              image_url: a.imageUrl || (a as { image_url?: string }).image_url,
              width: a.width,
              height: a.height,
              estimated_vision_tokens: a.estimatedVisionTokens,
              data: a.data,
            })),
          })),
        };

        const res = await fetch(`${API_BASE}/api/chat/completions`, {
          method: "POST",
          headers: getAuthHeaders({ "Content-Type": "application/json" }),
          credentials: "include",
          body: JSON.stringify(payload),
          signal: abortControllerRef.current.signal,
        });

        if (!res.ok || !res.body) {
          throw new Error(`Inference error (${res.status}): ${res.statusText}`);
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) {
            // Flush any remaining complete event before loop termination
            if (buffer.trim()) {
              const lines = buffer.trim().split("\n");
              let eventType = "message";
              const dataParts: string[] = [];
              for (const line of lines) {
                if (line.startsWith("event: ")) {
                  eventType = line.replace("event: ", "").trim();
                } else if (line.startsWith("data: ")) {
                  dataParts.push(line.replace("data: ", ""));
                }
              }
              const dataStr = dataParts.join("\n").trim();
              if (dataStr && dataStr !== "[DONE]") {
                try {
                  const parsed = JSON.parse(dataStr);
                  if (eventType === "content" && parsed.chunk) {
                    updateMessages((prev) =>
                      prev.map((m) =>
                        m.id === activeAssistantId ? { ...m, content: m.content + parsed.chunk } : m
                      )
                    );
                  } else if (eventType === "error") {
                    const errMsg = parsed.error || parsed.message || "Inference failed";
                    updateMessages((prev) =>
                      prev.map((m) =>
                        m.id === activeAssistantId
                          ? {
                              ...m,
                              isThinking: false,
                              isStreaming: false,
                              isSearching: false,
                              content: m.content
                                ? `${m.content}\n\n*[Error: ${errMsg}]*`
                                : `*[Error: ${errMsg}]*`,
                            }
                          : m
                      )
                    );
                  }
                } catch {}
              }
            }
            break;
          }

          buffer += decoder.decode(value, { stream: true });
          buffer = buffer.replace(/\r\n/g, "\n");
          const events = buffer.split("\n\n");
          buffer = events.pop() || "";

          for (const evt of events) {
            const lines = evt.split("\n");
            let eventType = "message";
            const dataParts: string[] = [];

            for (const line of lines) {
              if (line.startsWith("event: ")) {
                eventType = line.replace("event: ", "").trim();
              } else if (line.startsWith("data: ")) {
                dataParts.push(line.replace("data: ", ""));
              }
            }

            const dataStr = dataParts.join("\n").trim();
            if (!dataStr) continue;
            try {
              const parsed = JSON.parse(dataStr);
              if (eventType === "status") {
                if (parsed.stage === "model_switch") {
                  const switchedTo =
                    parsed.model_switched_to || parsed.model || undefined;
                  const fromModel = parsed.from_model || undefined;
                  const routedNotice =
                    parsed.message ||
                    (parsed.auto_resolved
                      ? `Auto-routed ${fromModel || "requested model"} → ${switchedTo || "instruct variant"}`
                      : fromModel && switchedTo && fromModel !== switchedTo
                        ? `Switched from ${fromModel} to ${switchedTo}`
                        : undefined);
                  updateMessages((prev) =>
                    prev.map((m) =>
                      m.id === activeAssistantId
                        ? {
                            ...m,
                            provider: parsed.provider || m.provider,
                            model: switchedTo || m.model,
                            routingNotice: routedNotice ?? m.routingNotice,
                          }
                        : m
                    )
                  );
                  if (switchedTo) {
                    onModelResolved?.({
                      provider: parsed.provider || undefined,
                      model: switchedTo,
                      fromModel,
                    });
                  }
                } else if (parsed.stage === "searching" || parsed.phase === "searching_web") {
                  updateMessages((prev) =>
                    prev.map((m) =>
                      m.id === activeAssistantId
                        ? {
                            ...m,
                            isSearching: true,
                            kbChecked: parsed.kb_checked ?? m.kbChecked,
                            kbMatches: parsed.kb_matches ?? m.kbMatches,
                          }
                        : m
                    )
                  );
                } else if (parsed.stage === "search_fallback") {
                  updateMessages((prev) =>
                    prev.map((m) =>
                      m.id === activeAssistantId
                        ? { ...m, isSearching: false, searchNotice: parsed.message }
                        : m
                    )
                  );
                } else {
                  updateMessages((prev) =>
                    prev.map((m) =>
                      m.id === activeAssistantId
                        ? {
                            ...m,
                            provider: parsed.provider || m.provider,
                            model: parsed.model || m.model,
                            isSearching: parsed.phase === "searching_web" ? true : false,
                            isThinking: parsed.phase === "answering" ? false : m.isThinking,
                            kbChecked: parsed.kb_checked ?? m.kbChecked,
                            webChecked: parsed.web_checked ?? m.webChecked,
                            kbMatches: parsed.kb_matches ?? m.kbMatches,
                            webMatches: parsed.web_matches ?? m.webMatches,
                            sourceMode: parsed.source_mode ?? m.sourceMode,
                            thinkLevel: parsed.think_level ?? m.thinkLevel,
                            thinkBudget: parsed.think_budget ?? m.thinkBudget,
                            thinkCapped: parsed.think_capped ?? m.thinkCapped,
                          }
                        : m
                    )
                  );
                }
              } else if (eventType === "sources" || eventType === "citations") {
                updateMessages((prev) =>
                  prev.map((m) =>
                    m.id === activeAssistantId ? { ...m, sources: parsed, isSearching: false } : m
                  )
                );
              } else if (eventType === "thinking" || eventType === "thinking_token") {
                updateMessages((prev) =>
                  prev.map((m) =>
                    m.id === activeAssistantId
                      ? {
                          ...m,
                          isThinking: true,
                          isSearching: false,
                          thinkingContent: (m.thinkingContent || "") + (parsed.chunk || ""),
                          thinkingDuration: parsed.duration_ms || m.thinkingDuration,
                          thinkingTokens: parsed.metrics?.thinking_tokens ?? m.thinkingTokens,
                          tokPerSec: parsed.metrics?.tokens_per_sec ?? m.tokPerSec,
                          ttftMs: parsed.metrics?.ttft_ms ?? m.ttftMs,
                        }
                      : m
                  )
                );
              } else if (eventType === "content" || eventType === "token") {
                updateMessages((prev) =>
                  prev.map((m) =>
                    m.id === activeAssistantId
                      ? {
                          ...m,
                          isThinking: false,
                          isSearching: false,
                          content: m.content + (parsed.chunk || ""),
                          tokenCount: parsed.metrics?.completion_tokens ?? m.tokenCount,
                          tokPerSec: parsed.metrics?.tokens_per_sec ?? m.tokPerSec,
                          ttftMs: parsed.metrics?.ttft_ms ?? m.ttftMs,
                        }
                      : m
                  )
                );
              } else if (eventType === "tool_call") {
                updateMessages((prev) =>
                  prev.map((m) => {
                    if (m.id !== activeAssistantId) return m;
                    const existing = m.toolCalls || [];
                    const tcId = String(parsed.id || `${parsed.name}-${existing.length}`);
                    if (existing.some((t) => t.id === tcId)) return m;
                    return {
                      ...m,
                      isThinking: false,
                      toolCalls: [
                        ...existing,
                        {
                          id: tcId,
                          name: String(parsed.name || "tool"),
                          arguments: parsed.arguments || {},
                          status: "running" as const,
                        },
                      ],
                    };
                  })
                );
              } else if (eventType === "tool_result") {
                updateMessages((prev) =>
                  prev.map((m) => {
                    if (m.id !== activeAssistantId) return m;
                    const existing = m.toolCalls || [];
                    const tcId = String(parsed.id || "");
                    const statusVal = parsed.error ? ("error" as const) : ("done" as const);
                    const matched = existing.some((t) => t.id === tcId);
                    const updated = matched
                      ? existing.map((t) =>
                          t.id === tcId
                            ? { ...t, result: parsed.result, error: parsed.error ?? null, status: statusVal }
                            : t
                        )
                      : [
                          ...existing,
                          {
                            id: tcId || `${parsed.name}-${existing.length}`,
                            name: String(parsed.name || "tool"),
                            arguments: parsed.arguments || {},
                            result: parsed.result,
                            error: parsed.error ?? null,
                            status: statusVal,
                          },
                        ];
                    return { ...m, toolCalls: updated };
                  })
                );
              } else if (eventType === "metrics") {
                updateMessages((prev) =>
                  prev.map((m) =>
                    m.id === activeAssistantId
                      ? {
                          ...m,
                          tokenCount: parsed.completion_tokens,
                          promptTokens: parsed.prompt_tokens ?? m.promptTokens,
                          thinkingTokens: parsed.thinking_tokens,
                          tokPerSec: parsed.tokens_per_sec,
                          ttftMs: parsed.ttft_ms,
                          responseTimeMs: parsed.total_duration_ms,
                          thinkLevel: parsed.think_level ?? m.thinkLevel,
                          thinkBudget: parsed.think_budget ?? m.thinkBudget,
                          thinkCapped: parsed.think_capped ?? m.thinkCapped,
                        }
                      : m
                  )
                );
              } else if (eventType === "telemetry") {
                updateMessages((prev) =>
                  prev.map((m) =>
                    m.id === activeAssistantId
                      ? {
                          ...m,
                          thinkLevel: parsed.think_level ?? m.thinkLevel,
                          thinkingTokens: parsed.think_tokens ?? m.thinkingTokens,
                          thinkBudget: parsed.think_budget ?? m.thinkBudget,
                          thinkCapped: parsed.think_capped ?? m.thinkCapped,
                          tokenCount: parsed.answer_tokens ?? m.tokenCount,
                          tokPerSec: parsed.tok_per_s ?? m.tokPerSec,
                          ttftMs: parsed.ttft_ms ?? m.ttftMs,
                          kbMatches: parsed.kb_matches ?? m.kbMatches,
                          webMatches: parsed.web_matches ?? m.webMatches,
                          sourceMode: parsed.source_mode ?? m.sourceMode,
                        }
                      : m
                  )
                );
              } else if (eventType === "error") {
                const errMsg = parsed.error || parsed.message || "Inference failed";
                updateMessages((prev) =>
                  prev.map((m) =>
                    m.id === activeAssistantId
                      ? {
                          ...m,
                          isThinking: false,
                          isStreaming: false,
                          isSearching: false,
                          content: m.content
                            ? `${m.content}\n\n*[Error: ${errMsg}]*`
                            : `*[Error: ${errMsg}]*`,
                        }
                      : m
                  )
                );
              } else if (eventType === "done") {
                if (parsed.session_id && onSessionCreated && !sessionId) {
                  onSessionCreated(parsed.session_id);
                }
                const nextAssistantId = parsed.message_id || activeAssistantId;
                const prevAssistantId = activeAssistantId;
                activeAssistantId = nextAssistantId;
                updateMessages((prev) =>
                  prev.map((m) => {
                    if (opts.clientUserMsgId && parsed.user_message_id && m.id === opts.clientUserMsgId) {
                      return { ...m, id: parsed.user_message_id };
                    }
                    if (m.id === prevAssistantId) {
                      return {
                        ...m,
                        id: nextAssistantId,
                        isThinking: false,
                        isStreaming: false,
                        isSearching: false,
                        thinkLevel: parsed.think_level ?? m.thinkLevel,
                        thinkBudget: parsed.think_budget ?? m.thinkBudget,
                        thinkCapped: parsed.think_capped ?? m.thinkCapped,
                        kbMatches: parsed.kb_matches ?? m.kbMatches,
                        webMatches: parsed.web_matches ?? m.webMatches,
                        sourceMode: parsed.source_mode ?? m.sourceMode,
                        energyJ: parsed.energy_j !== undefined ? parsed.energy_j : m.energyJ,
                        idleShareJ: parsed.idle_share_j !== undefined ? parsed.idle_share_j : m.idleShareJ,
                        cost: parsed.cost !== undefined ? parsed.cost : m.cost,
                        currency: parsed.currency || m.currency || "USD",
                        energyMethod: parsed.method || m.energyMethod,
                        tariff: parsed.tariff !== undefined ? parsed.tariff : m.tariff,
                        idlePowerW: parsed.idle_power_w !== undefined ? parsed.idle_power_w : m.idlePowerW,
                      };
                    }
                    return m;
                  })
                );
              }
            } catch {}
          }
        }
      } catch (err: any) {
        if (err.name === "AbortError") {
          updateMessages((prev) =>
            prev.map((m) =>
              m.id === activeAssistantId
                ? {
                    ...m,
                    isThinking: false,
                    isStreaming: false,
                    isSearching: false,
                    content: m.content || "*[Generation stopped]*",
                  }
                : m
            )
          );
        } else {
          updateMessages((prev) =>
            prev.map((m) =>
              m.id === activeAssistantId
                ? {
                    ...m,
                    isThinking: false,
                    isStreaming: false,
                    isSearching: false,
                    content: m.content + `\n\n*[Error: ${err?.message || "Inference failed"}]*`,
                  }
                : m
            )
          );
        }
      } finally {
        isGeneratingRef.current = false;
        lastSentRef.current = null;
        setIsGenerating(false);
        abortControllerRef.current = null;
        updateMessages((prev) =>
          prev.map((m) =>
            m.id === activeAssistantId && m.isStreaming
              ? { ...m, isStreaming: false, isThinking: false, isSearching: false }
              : m
          )
        );
      }
    },
    [selectedProvider, selectedModel, sessionId, settings, updateMessages, onSessionCreated, onModelResolved]
  );

  const _createAssistantStub = useCallback(
    (): Message => ({
      id: crypto.randomUUID(),
      role: "assistant",
      content: "",
      thinkingContent: "",
      isThinking: false,
      isStreaming: true,
      isSearching: settings.web_search ?? false,
      sources: [],
      thinkingDuration: 0,
      provider: selectedProvider,
      model: selectedModel,
      thinkLevel: settings.think_level || (settings.enable_thinking ? "medium" : "fast"),
      thinkBudget: settings.enable_thinking ? (settings.reasoning_budget ?? 1024) : 0,
      createdAt: new Date().toISOString(),
    }),
    [selectedProvider, selectedModel, settings.web_search, settings.enable_thinking, settings.think_level, settings.reasoning_budget]
  );

  const sendMessage = useCallback(
    async (content: string) => {
      if (!content.trim() || isGeneratingRef.current) return;
      // Idempotency: ignore duplicate sends of the same content
      if (lastSentRef.current && lastSentRef.current.content === content.trim()) return;
      isGeneratingRef.current = true;
      setIsActive(true);
      setIsGenerating(true);

      const clientMsgId = crypto.randomUUID();
      lastSentRef.current = { content: content.trim(), clientMsgId };

      const readyFileIds = attachments.filter((a) => a.fileId).map((a) => a.fileId as string);
      const userMsg: Message = {
        id: crypto.randomUUID(),
        role: "user",
        content,
        attachments: attachments.length > 0 ? [...attachments] : undefined,
      };
      const assistantMsg = _createAssistantStub();
      const updatedHistory = [...messages, userMsg];
      updateMessages(() => [...updatedHistory, assistantMsg]);
      setAttachments([]);

      await streamAssistantResponse(updatedHistory, assistantMsg.id, {
        attachedFileIds: readyFileIds,
        clientMsgId,
        clientUserMsgId: userMsg.id,
      });
    },
    [attachments, messages, _createAssistantStub, updateMessages, streamAssistantResponse]
  );

  const regenerateFromHistory = useCallback(
    async (truncatedHistory: Message[]) => {
      if (!truncatedHistory.length || isGeneratingRef.current) return;
      isGeneratingRef.current = true;
      setIsActive(true);
      setIsGenerating(true);

      const assistantMsg = _createAssistantStub();
      updateMessages(() => [...truncatedHistory, assistantMsg]);
      await streamAssistantResponse(truncatedHistory, assistantMsg.id, { regenerateFromExisting: true });
    },
    [_createAssistantStub, updateMessages, streamAssistantResponse]
  );

  const deleteMessage = useCallback(
    async (id: string) => {
      updateMessages((prev) => prev.filter((m) => m.id !== id));
      await deleteMessageApi(id);
    },
    [updateMessages]
  );

  const loadMessages = useCallback((msgs: Message[]) => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    isGeneratingRef.current = false;
    lastSentRef.current = null;
    setIsGenerating(false);
    setMessages(msgs);
    setAttachments([]);
    setIsActive(msgs.length > 0);
  }, []);

  const resetChat = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    isGeneratingRef.current = false;
    lastSentRef.current = null;
    setIsGenerating(false);
    setMessages([]);
    setAttachments([]);
    setIsActive(false);
  }, []);

  return {
    messages,
    attachments,
    isActive,
    isGenerating,
    settings,
    updateSettings,
    stopGenerating,
    sendMessage,
    regenerateFromHistory,
    deleteMessage,
    addAttachment,
    removeAttachment,
    resetChat,
    loadMessages,
  };
}
