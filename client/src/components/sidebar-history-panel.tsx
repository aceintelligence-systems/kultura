"use client";

import React, { useState } from "react";
import type { ChatSession } from "@/types/chat";

function IcoSearch() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
      <circle cx="11" cy="11" r="7" />
      <line x1="21" y1="21" x2="16.65" y2="16.65" />
    </svg>
  );
}

function IcoPlus() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
      <line x1="12" y1="5" x2="12" y2="19" />
      <line x1="5" y1="12" x2="19" y2="12" />
    </svg>
  );
}

function IcoClose() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  );
}

function IcoTrash() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
      <path d="M10 11v6M14 11v6" />
      <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
    </svg>
  );
}

interface SidebarHistoryPanelProps {
  panelWidth: number;
  sessions: ChatSession[];
  activeSessionId: string | null;
  onClose: () => void;
  onNewChat: () => void;
  onOpenSession: (session: ChatSession) => void;
  onDeleteSession: (id: string) => void;
  onDragStart: (e: React.MouseEvent) => void;
}

export function SidebarHistoryPanel({
  panelWidth,
  sessions,
  activeSessionId,
  onClose,
  onNewChat,
  onOpenSession,
  onDeleteSession,
  onDragStart,
}: SidebarHistoryPanelProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const q = searchQuery.trim().toLowerCase();
  const filteredSessions = q
    ? sessions.filter(
        (s) =>
          s.title.toLowerCase().includes(q) ||
          (s.preview && s.preview.toLowerCase().includes(q))
      )
    : sessions;

  return (
    <div className="relative flex h-full flex-shrink-0" style={{ width: panelWidth }}>
      <div
        className="flex flex-col h-full w-full overflow-hidden border-r"
        style={{ backgroundColor: "var(--bg-shell)", borderColor: "var(--border-subtle)" }}
      >
        <div
          className="flex items-center justify-between px-4 py-3 flex-shrink-0 border-b"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <span className="editorial-eyebrow">Chat History</span>
          <button
            onClick={onClose}
            aria-label="Close"
            className="text-[var(--text-muted)] hover:text-[var(--text-primary)] transition cursor-pointer"
          >
            <IcoClose />
          </button>
        </div>

        <button
          onClick={onNewChat}
          className="flex items-center gap-2.5 w-full px-4 py-3 text-xs font-medium flex-shrink-0 text-left hover:bg-[var(--bg-elevated)] transition border-b cursor-pointer"
          style={{ color: "var(--accent-warm)", borderColor: "var(--border-subtle)" }}
        >
          <IcoPlus /> New Chat
        </button>

        <div
          className="px-3 py-2 flex-shrink-0 border-b"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <div
            className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-xs"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-subtle)",
              color: "var(--text-primary)",
            }}
          >
            <span className="text-[var(--text-muted)] shrink-0">
              <IcoSearch />
            </span>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search chats..."
              aria-label="Search chats"
              className="w-full bg-transparent outline-none text-xs placeholder:text-[var(--text-muted)]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Clear search"
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
              >
                <IcoClose />
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto py-1.5">
          {filteredSessions.length === 0 && (
            <p className="px-4 py-4 text-xs text-[var(--text-muted)]">
              {q ? "No matching chats." : "No chats yet."}
            </p>
          )}
          {filteredSessions.map((s) => {
            const isActive = s.id === activeSessionId;
            return (
              <div
                key={s.id}
                onClick={() => onOpenSession(s)}
                className="flex items-center justify-between gap-1 px-3 py-2.5 mx-1.5 rounded-lg cursor-pointer hover:bg-[var(--bg-elevated)] group transition-colors"
                style={{ backgroundColor: isActive ? "var(--bg-elevated)" : "transparent" }}
              >
                <div className="flex-1 min-w-0">
                  <p className="text-sm truncate font-medium text-[var(--text-primary)]">{s.title}</p>
                  <p className="text-xs truncate mt-0.5 text-[var(--text-muted)]">{s.preview}</p>
                </div>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteSession(s.id);
                  }}
                  aria-label="Delete session"
                  className="opacity-0 group-hover:opacity-100 p-1 text-[var(--text-muted)] hover:text-red-500 transition cursor-pointer"
                >
                  <IcoTrash />
                </button>
              </div>
            );
          })}
        </div>
      </div>

      <div
        onMouseDown={onDragStart}
        className="absolute right-0 top-0 h-full z-20 w-1.5 cursor-col-resize hover:bg-[var(--border-strong)] transition-colors"
      />
    </div>
  );
}
