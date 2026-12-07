"use client";

import { useState, useCallback } from "react";
import { AuthModal } from "@/components/auth-modal";
import { AuthProvider, useAuth } from "@/context/auth-context";
import { AuthorizationProvider } from "@/context/authorization-context";
import { WorkspaceShell, type WorkspaceView } from "@/components/workspace-shell";
import { useWorkspaceSessions } from "@/hooks/use-workspace-sessions";
import type { ChatSession } from "@/types/chat";

function HomeContent() {
  const { user, loading, refreshUser } = useAuth();
  const [activeView, setActiveView] = useState<WorkspaceView>("chat");
  const [hubPreselectedProvider, setHubPreselectedProvider] = useState("ollama");

  const ws = useWorkspaceSessions(user);

  const handleOpenHub = useCallback((prov?: string) => {
    if (prov) setHubPreselectedProvider(prov);
    setActiveView("hub");
  }, []);

  const handleOpenSession = async (session: ChatSession) => {
    setActiveView("chat");
    await ws.openSession(session);
  };

  const handleNewChat = () => {
    ws.resetToNewChat();
    setActiveView("chat");
  };

  if (loading) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-[var(--bg-canvas)] text-[var(--text-muted)]">
        <div className="flex flex-col items-center gap-3">
          <div className="w-7 h-7 border-2 border-[var(--accent-warm)] border-t-transparent rounded-full animate-spin" />
          <span className="editorial-eyebrow">Authenticating Kultura…</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-[var(--bg-canvas)] p-6 text-center">
        <div className="max-w-md space-y-2">
          <p className="editorial-eyebrow">Self-Hosted AI Infrastructure</p>
          <h2 className="editorial-display text-3xl">Private Inference Platform</h2>
          <p className="text-sm text-[var(--text-secondary)]">
            Please sign in to access Chat, Model Hub, and local inference engines.
          </p>
        </div>
      </div>
    );
  }

  return (
    <WorkspaceShell
      user={user}
      onRefreshUser={refreshUser}
      sessions={ws.sessions}
      activeSessionId={ws.activeSessionId}
      activeView={activeView}
      onSelectView={setActiveView}
      onNewChat={handleNewChat}
      onOpenSession={handleOpenSession}
      onDeleteSession={ws.handleDeleteSession}
      activeDownloadsCount={ws.activeDownloadsCount}
      selectedProvider={ws.selectedProvider}
      onSelectProvider={ws.setSelectedProvider}
      selectedModel={ws.selectedModel}
      onSelectModel={ws.setSelectedModel}
      isModelReady={ws.isModelReady}
      setIsModelReady={ws.setIsModelReady}
      onOpenHub={handleOpenHub}
      modelRefreshKey={ws.modelRefreshKey}
      hubPreselectedProvider={hubPreselectedProvider}
      onModelDownloaded={ws.bumpModelRefresh}
      isActive={ws.chat.isActive}
      messages={ws.chat.messages}
      onDeleteMessage={ws.chat.deleteMessage}
      onSend={ws.chat.sendMessage}
      onStop={ws.chat.stopGenerating}
      onAddFile={ws.chat.addAttachment}
      onRemoveFile={ws.chat.removeAttachment}
      attachments={ws.chat.attachments}
      isGenerating={ws.chat.isGenerating}
      settings={ws.chat.settings}
      onUpdateSettings={ws.chat.updateSettings}
    />
  );
}

export default function Home() {
  return (
    <AuthProvider>
      <AuthorizationProvider>
        <HomeContent />
        <AuthModal isMandatory={true} />
      </AuthorizationProvider>
    </AuthProvider>
  );
}
