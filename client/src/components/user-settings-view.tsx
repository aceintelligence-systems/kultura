"use client";

import { useState } from "react";
import type { User } from "@/types/auth";
import { useTheme } from "@/context/theme-context";
import { useUserSettings } from "@/hooks/use-user-settings";
import { SettingsProfileTab } from "./settings-profile-tab";
import { SettingsKeysTab } from "./settings-keys-tab";
import { CodingAgentsTab, PersonalUsageTab } from "./settings-agents-usage-tab";

interface UserSettingsViewProps {
  currentUser: User | null;
  onUserUpdated?: (updated: User) => void;
  onBackToChat?: () => void;
}

export function UserSettingsView({ currentUser, onUserUpdated, onBackToChat }: UserSettingsViewProps) {
  const { theme, toggleTheme } = useTheme();
  const isLight = theme === "light";
  const [activeTab, setActiveTab] = useState<"profile" | "api_keys" | "coding_agents" | "usage">("profile");
  const [selectedAgentId, setSelectedAgentId] = useState<string>("cursor");

  const s = useUserSettings(currentUser, onUserUpdated);

  return (
    <div className="flex flex-col h-full overflow-y-auto bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <header className="px-6 py-4 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] flex items-center justify-between sticky top-0 z-20">
        <div className="flex items-center gap-3.5">
          {onBackToChat && (
            <button
              onClick={onBackToChat}
              className="px-2.5 py-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] text-xs flex items-center gap-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition cursor-pointer"
            >
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
              </svg>
              Chat
            </button>
          )}
          <div>
            <p className="editorial-eyebrow mb-0.5">Account</p>
            <h1 className="editorial-display text-2xl">Settings &amp; Developer Keys</h1>
            <p className="text-xs text-[var(--text-muted)]">
              Manage your profile, generate coding agent API keys, and monitor personal consumption
            </p>
          </div>
        </div>

        <button
          onClick={toggleTheme}
          className="px-3.5 py-1.5 text-xs rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] text-[var(--text-primary)] flex items-center gap-2 transition cursor-pointer"
        >
          <span>{isLight ? "Light Mode (Alabaster)" : "Dark Mode (Obsidian)"}</span>
        </button>
      </header>

      <div className="max-w-5xl mx-auto w-full p-6 space-y-6">
        <div className="flex border-b border-[var(--border-subtle)] gap-2">
          {[
            { id: "profile", label: "My Profile" },
            { id: "api_keys", label: `API Keys (${s.apiKeys.length})` },
            { id: "coding_agents", label: "Coding Agents Guide" },
            { id: "usage", label: "Personal Usage" },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as typeof activeTab)}
              className={`px-4 py-2.5 text-xs font-medium border-b-2 transition -mb-[1px] cursor-pointer ${
                activeTab === tab.id
                  ? "border-[var(--accent-warm)] text-[var(--text-primary)]"
                  : "border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {activeTab === "profile" && (
          <SettingsProfileTab
            currentUser={currentUser}
            avatarUrl={s.avatarUrl}
            onChangeAvatarUrl={s.setAvatarUrl}
            designation={s.designation}
            onChangeDesignation={s.setDesignation}
            bio={s.bio}
            onChangeBio={s.setBio}
            savingProfile={s.savingProfile}
            profileSuccessMsg={s.profileSuccessMsg}
            onSubmit={s.handleSaveProfile}
          />
        )}

        {activeTab === "api_keys" && (
          <SettingsKeysTab
            apiKeys={s.apiKeys}
            newKeyName={s.newKeyName}
            onChangeNewKeyName={s.setNewKeyName}
            newKeyBudget={s.newKeyBudget}
            onChangeNewKeyBudget={s.setNewKeyBudget}
            createdRawKey={s.createdRawKey}
            onDismissCreatedKey={() => s.setCreatedRawKey(null)}
            creatingKey={s.creatingKey}
            copiedKey={s.copiedKey}
            onCopyKey={(k) => s.handleCopy(k)}
            onCreateKey={s.handleCreateApiKey}
            onRevokeKey={s.handleRevokeApiKey}
          />
        )}

        {activeTab === "coding_agents" && (
          <CodingAgentsTab
            selectedAgentId={selectedAgentId}
            onSelectAgent={setSelectedAgentId}
            copiedSnippet={s.copiedSnippet}
            onCopySnippet={(snip) => s.handleCopy(snip, true)}
          />
        )}

        {activeTab === "usage" && (
          <PersonalUsageTab usage={s.usage} loadingUsage={s.loadingUsage} onRefresh={s.loadUsage} />
        )}
      </div>
    </div>
  );
}
