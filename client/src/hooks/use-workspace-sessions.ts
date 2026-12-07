"use client";

import { useState, useEffect, useCallback } from "react";
import { useChat } from "@/hooks/use-chat";
import type { User } from "@/types/auth";
import type { ChatSession, Message } from "@/types/chat";
import { fetchSessions, fetchSessionMessages, deleteSessionApi, subscribeToDownloadsStream } from "@/lib/api";

export function useWorkspaceSessions(user: User | null) {
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [selectedProvider, setSelectedProvider] = useState("ollama");
  const [selectedModel, setSelectedModel] = useState("qwen3.5:4b");
  const [isModelReady, setIsModelReady] = useState(false);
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

  const { loadMessages, resetChat } = chat;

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
    const unsub = subscribeToDownloadsStream((items) => {
      setActiveDownloadsCount(items.filter((d) => d.status === "downloading" || d.status === "pending").length);
    });
    return () => unsub();
  }, []);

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
    chat,
  };
}
