"use client";

import { useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import type { ModelInfo } from "@/types/provider";
import { SidebarRail } from "@/components/sidebar-rail";
import { WelcomeScreen } from "@/components/welcome-screen";
import { MessageList } from "@/components/message-list";
import { PromptComposer } from "@/components/prompt-composer";
import { ProviderModelSelector } from "@/components/provider-model-selector";
import { ModelHubView } from "@/components/model-hub-view";
import { UsersManagementView } from "@/components/users-management-view";
import { ObservabilityView } from "@/components/observability-view";
import { UserSettingsView } from "@/components/user-settings-view";
import { EnergyCostView } from "@/components/energy-cost-view";
import { KnowledgeView } from "@/components/knowledge-view";
import { PermissionGate, AccessDeniedView } from "@/components/permission-gate";
import type { User } from "@/types/auth";
import type { ChatSession, Message, FileAttachment, ChatInferenceSettings } from "@/types/chat";

export type WorkspaceView = "chat" | "hub" | "users" | "observability" | "settings" | "energy" | "knowledge";

interface WorkspaceShellProps {
  user: User;
  onRefreshUser: () => void;
  sessions: ChatSession[];
  activeSessionId: string | null;
  activeView: WorkspaceView;
  onSelectView: (v: WorkspaceView) => void;
  onNewChat: () => void;
  onOpenSession: (session: ChatSession) => void;
  onDeleteSession: (id: string) => void;
  activeDownloadsCount: number;
  selectedProvider: string;
  onSelectProvider: (p: string) => void;
  selectedModel: string;
  onSelectModel: (m: string) => void;
  isModelReady: boolean;
  setIsModelReady: (ready: boolean) => void;
  onOpenHub: (prov?: string) => void;
  modelRefreshKey: number;
  hubPreselectedProvider: string;
  onModelDownloaded: () => void;
  isActive: boolean;
  messages: Message[];
  onEditMessage: (id: string, newContent: string, updatedAttachments?: FileAttachment[]) => void;
  onSend: (content: string) => void;
  onStop: () => void;
  onAddFile: (file: File) => void;
  onRemoveFile: (id: string) => void;
  attachments: FileAttachment[];
  isGenerating: boolean;
  settings: ChatInferenceSettings;
  onUpdateSettings: (next: Partial<ChatInferenceSettings>) => void;
  onCompactSession?: () => Promise<void> | void;
  isCompacting?: boolean;
  compactStatus?: string | null;
  compactError?: string | null;
}

export function WorkspaceShell(props: WorkspaceShellProps) {
  const {
    user,
    onRefreshUser,
    sessions,
    activeSessionId,
    activeView,
    onSelectView,
    onNewChat,
    onOpenSession,
    onDeleteSession,
    activeDownloadsCount,
    selectedProvider,
    onSelectProvider,
    selectedModel,
    onSelectModel,
    isModelReady,
    setIsModelReady,
    onOpenHub,
    modelRefreshKey,
    hubPreselectedProvider,
    onModelDownloaded,
    isActive,
    messages,
    onEditMessage,
    onSend,
    onStop,
    onAddFile,
    onRemoveFile,
    attachments,
    isGenerating,
    settings,
    onUpdateSettings,
    onCompactSession,
    isCompacting,
    compactStatus,
    compactError,
  } = props;
  const pathname = usePathname();
  const isChatPath = pathname === "/" || pathname === "/chat" || pathname.startsWith("/chat/");
  const isChatRoute = isChatPath && activeView === "chat";
  const [providerModels, setProviderModels] = useState<ModelInfo[]>([]);
  const activeModelInfo = providerModels.find(
    (m) => m.name === selectedModel || m.id === selectedModel
  );
  const supportsVision = activeModelInfo?.supports_vision !== false;
  const lastAssistant = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      if (m.role === "assistant" && m.model) {
        return { provider: m.provider, model: m.model };
      }
    }
    return null;
  }, [messages]);
  const sharedComposerProps = {
    onSend, onStop, onAddFile, onRemoveFile, attachments,
    disabled: !selectedModel, isGenerating, isModelReady: true,
    selectedProvider, selectedModel, providerModels, messages, settings, onUpdateSettings,
  };

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <SidebarRail
        sessions={sessions}
        activeSessionId={activeSessionId}
        onNewChat={onNewChat}
        onOpenSession={onOpenSession}
        onDeleteSession={onDeleteSession}
        activeView={activeView}
        onSelectView={onSelectView}
        activeDownloadsCount={activeDownloadsCount}
      />

      <div className="flex flex-col flex-1 min-w-0 overflow-hidden">
        {isChatRoute && (
          <ProviderModelSelector
            selectedProvider={selectedProvider}
            selectedModel={selectedModel}
            onModelsChange={setProviderModels}
            onSelectProvider={onSelectProvider}
            onSelectModel={onSelectModel}
            isModelReady={isModelReady}
            setIsModelReady={setIsModelReady}
            onOpenHub={onOpenHub}
            refreshKey={modelRefreshKey}
            isGenerating={isGenerating}
            lastAssistant={lastAssistant}
            enabled={isChatRoute}
          />
        )}

        {activeView === "observability" ? (
          <PermissionGate
            permission="observability:view"
            fallback={
              <AccessDeniedView
                title="Observability Access Restricted"
                message="Viewing telemetry, p95 latency, and token consumption logs requires administrator privileges."
              />
            }
          >
            <ObservabilityView onBackToChat={() => onSelectView("chat")} />
          </PermissionGate>
        ) : activeView === "energy" ? (
          <EnergyCostView onClose={() => onSelectView("chat")} />
        ) : activeView === "knowledge" ? (
          <KnowledgeView />
        ) : activeView === "settings" ? (
          <UserSettingsView
            currentUser={user}
            onUserUpdated={onRefreshUser}
            onBackToChat={() => onSelectView("chat")}
          />
        ) : activeView === "users" ? (
          <PermissionGate
            permission="users:manage"
            fallback={
              <AccessDeniedView
                title="User Management Restricted"
                message="Creating, updating, and revoking user accounts requires administrator privileges."
              />
            }
          >
            <UsersManagementView onClose={() => onSelectView("chat")} />
          </PermissionGate>
        ) : activeView === "hub" ? (
          <ModelHubView
            initialProvider={hubPreselectedProvider || selectedProvider}
            onModelDownloaded={onModelDownloaded}
            onClose={() => onSelectView("chat")}
          />
        ) : isActive ? (
          <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
            <MessageList
              messages={messages}
              isGenerating={isGenerating}
              supportsVision={supportsVision}
              onEditMessage={onEditMessage}
            />
            <div className="mx-auto w-full max-w-2xl px-4 pb-6 pt-2">
              <PromptComposer
                {...sharedComposerProps}
                activeSessionId={activeSessionId}
                onCompactSession={onCompactSession}
                isCompacting={isCompacting}
                compactStatus={compactStatus}
                compactError={compactError}
              />
            </div>
          </div>
        ) : (
          <WelcomeScreen {...sharedComposerProps} />
        )}
      </div>
    </div>
  );
}
