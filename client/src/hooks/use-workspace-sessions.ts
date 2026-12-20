"use client";

import { useState, useEffect, useCallback } from "react";
import { useChat } from "@/hooks/use-chat";
import { useSessionCompact } from "@/hooks/use-session-compact";
import type { User } from "@/types/auth";
import type { ChatSession, Message } from "@/types/chat";
import { fetchSessions, fetchSessionMessages, deleteSessionApi, subscribeToDownloadsStream } from "@/lib/api";
import { editPromptBranchApi } from "@/lib/session-edit-api";
import { useInferenceSelection } from "@/context/inference-context";

export function useWorkspaceSessions(user: User | null) {
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const {
    selectedProvider,
    setSelectedProvider,
    selectedModel,
    setSelectedModel,
    isModelReady,
    setIsModelReady,
  } = useInferenceSelection();
  const [activeDownloadsCount, setActiveDownloadsCount] = useState(0);
  const [modelRefreshKey, setModelRefreshKey] = useState(0);

  const loadRemoteSessions = useCallback(async () => {
    if (!user) return;
    setSessions(await fetchSessions());
  }, [user]);

  const chat = useChat({
    sessionId: activeSessionId,
    selectedProvider,
    selectedModel,
    onModelResolved: useCallback(
      ({ provider, model }: { provider?: string; model?: string }) => {
        if (provider && provider !== selectedProvider) setSelectedProvider(provider);
        if (model && model !== selectedModel) setSelectedModel(model);
      },
      [selectedProvider, selectedModel, setSelectedProvider, setSelectedModel]
    ),
    onSessionCreated: (newId: string) => {
      setActiveSessionId(newId);
      loadRemoteSessions();
      if (typeof window !== "undefined") {
        const url = new URL(window.location.href);
        url.searchParams.set("session", newId);
        window.history.pushState({}, "", url.toString());
      }
    },
    onMessagesChange: useCallback(
      (msgs: Message[]) => {
        if (!msgs.length) return;
        setSessions((prev) =>
          prev.map((s) =>
            s.id === activeSessionId
              ? { ...s, messages: msgs, preview: msgs.find((m) => m.role === "user")?.content.slice(0, 60) ?? s.preview }
              : s
          )
        );
      },
      [activeSessionId]
    ),
  });

  useEffect(() => {
    if (user) loadRemoteSessions();
    else setSessions([]);
  }, [user, loadRemoteSessions]);

  const { loadMessages, resetChat, regenerateFromHistory } = chat;
  const compact = useSessionCompact({
    activeSessionId,
    selectedProvider,
    selectedModel,
    messages: chat.messages,
    loadMessages,
  });

  useEffect(() => {
    async function init() {
      if (!user) return;
      const list = await fetchSessions();
      setSessions(list);
      if (typeof window !== "undefined") {
        const urlSessionId = new URLSearchParams(window.location.search).get("session");
        if (urlSessionId && list.some((s) => s.id === urlSessionId)) {
          setActiveSessionId(urlSessionId);
          loadMessages(await fetchSessionMessages(urlSessionId));
          return;
        }
      }
      setActiveSessionId(null);
      resetChat();
    }
    init();
  }, [user, loadMessages, resetChat]);

  useEffect(() => {
    if (!user) {
      setActiveDownloadsCount(0);
      return;
    }
    const unsub = subscribeToDownloadsStream((items) => {
      setActiveDownloadsCount(items.filter((d) => d.status === "downloading" || d.status === "pending").length);
    });
    return () => unsub();
  }, [user]);

  const openSession = async (session: ChatSession) => {
    setActiveSessionId(session.id);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("session", session.id);
      window.history.pushState({}, "", url.toString());
    }
    loadMessages(await fetchSessionMessages(session.id));
  };

  const resetToNewChat = () => {
    setActiveSessionId(null);
    resetChat();
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.delete("session");
      window.history.pushState({}, "", url.pathname);
    }
  };

  const handleDeleteSession = async (id: string) => {
    await deleteSessionApi(id);
    setSessions((prev) => prev.filter((s) => s.id !== id));
    if (activeSessionId === id) resetToNewChat();
  };

  const editPromptAndRegenerate = useCallback(
    async (
      messageId: string,
      newContent: string,
      updatedAttachments?: import("@/types/chat").FileAttachment[]
    ) => {
      const idx = chat.messages.findIndex((m) => m.id === messageId);
      if (idx === -1) return;
      const target = chat.messages[idx];
      const finalAttachments =
        updatedAttachments !== undefined ? updatedAttachments : target.attachments;
      let branchMsgs: Message[];
      if (activeSessionId) {
        try {
          branchMsgs = await editPromptBranchApi(
            activeSessionId,
            messageId,
            newContent,
            finalAttachments
          );
        } catch {
          branchMsgs = [
            ...chat.messages.slice(0, idx),
            { ...target, content: newContent, attachments: finalAttachments },
          ];
        }
      } else {
        branchMsgs = [
          ...chat.messages.slice(0, idx),
          { ...target, content: newContent, attachments: finalAttachments },
        ];
      }
      await regenerateFromHistory(branchMsgs);
    },
    [activeSessionId, chat.messages, regenerateFromHistory]
  );

  return {
    sessions,
    activeSessionId,
    selectedProvider,
    setSelectedProvider,
    selectedModel,
    setSelectedModel,
    isModelReady,
    setIsModelReady,
    activeDownloadsCount,
    modelRefreshKey,
    bumpModelRefresh: useCallback(() => setModelRefreshKey((p) => p + 1), []),
    openSession,
    resetToNewChat,
    handleDeleteSession,
    editPromptAndRegenerate,
    chat,
    ...compact,
  };
}
