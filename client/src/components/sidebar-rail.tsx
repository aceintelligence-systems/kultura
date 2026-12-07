"use client";

import { useState, useRef, useCallback, useEffect } from "react";
import { Boxes, Users, User as UserIcon, Activity, Settings, Zap, BookOpen } from "lucide-react";
import { PixelMLogoBox } from "./brand-logo";
import { SidebarHistoryPanel } from "./sidebar-history-panel";
import { RailBtn, IcoPlus, IcoClock } from "./sidebar-rail-button";
import type { ChatSession } from "@/types/chat";
import { useAuth } from "@/context/auth-context";
import { useAuthorization } from "@/context/authorization-context";

const RAIL_W = 54;
const PANEL_MIN = 220;
const PANEL_MAX = 480;
const PANEL_DEFAULT = 268;

type SidebarView = "chat" | "hub" | "users" | "observability" | "settings" | "energy" | "knowledge";

interface SidebarRailProps {
  sessions: ChatSession[];
  activeSessionId: string | null;
  onNewChat: () => void;
  onOpenSession: (session: ChatSession) => void;
  onDeleteSession: (id: string) => void;
  activeView?: SidebarView;
  onSelectView?: (view: SidebarView) => void;
  activeDownloadsCount?: number;
}

export function SidebarRail({
  sessions,
  activeSessionId,
  onNewChat,
  onOpenSession,
  onDeleteSession,
  activeView = "chat",
  onSelectView,
  activeDownloadsCount = 0,
}: SidebarRailProps) {
  const { user, openAuthModal } = useAuth();
  const { can } = useAuthorization();
  const [historyOpen, setHistoryOpen] = useState(false);
  const [panelWidth, setPanelWidth] = useState(PANEL_DEFAULT);
  const dragging = useRef(false);
  const startX = useRef(0);
  const startW = useRef(PANEL_DEFAULT);

  const onDragStart = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      dragging.current = true;
      startX.current = e.clientX;
      startW.current = panelWidth;
      document.body.style.cursor = "col-resize";
    },
    [panelWidth]
  );

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!dragging.current) return;
      setPanelWidth(Math.min(PANEL_MAX, Math.max(PANEL_MIN, startW.current + (e.clientX - startX.current))));
    };
    const onUp = () => {
      if (!dragging.current) return;
      dragging.current = false;
      document.body.style.cursor = "";
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, []);

  const isAdmin = user?.role === "admin";

  return (
    <div
      className="flex h-full flex-shrink-0"
      style={{ width: historyOpen ? RAIL_W + panelWidth : RAIL_W, transition: "width 0.18s ease" }}
    >
      <aside
        className="flex flex-col items-center py-4 gap-2 h-full flex-shrink-0 border-r"
        style={{ width: RAIL_W, backgroundColor: "var(--bg-shell)", borderColor: "var(--border-subtle)" }}
      >
        <button
          onClick={() => {
            onSelectView?.("chat");
            setHistoryOpen((p) => !p);
          }}
          title="Toggle history"
          className="mb-2 mt-0.5 hover:opacity-80 cursor-pointer"
        >
          <PixelMLogoBox size={34} />
        </button>

        <RailBtn label="New Chat" onClick={() => { onNewChat(); onSelectView?.("chat"); setHistoryOpen(false); }}>
          <IcoPlus />
        </RailBtn>
        <RailBtn label="History" active={historyOpen} onClick={() => setHistoryOpen((p) => !p)}>
          <IcoClock />
        </RailBtn>
        <RailBtn
          label="Model Hub"
          active={activeView === "hub"}
          badge={activeDownloadsCount}
          onClick={() => { onSelectView?.(activeView === "hub" ? "chat" : "hub"); setHistoryOpen(false); }}
        >
          <Boxes className="w-4 h-4" />
        </RailBtn>

        {can("observability:view") && (
          <RailBtn
            label="Observability Dashboard"
            active={activeView === "observability"}
            onClick={() => { onSelectView?.(activeView === "observability" ? "chat" : "observability"); setHistoryOpen(false); }}
          >
            <Activity className="w-4 h-4" />
          </RailBtn>
        )}

        <RailBtn
          label="Energy & Cost Ledger"
          active={activeView === "energy"}
          onClick={() => { onSelectView?.(activeView === "energy" ? "chat" : "energy"); setHistoryOpen(false); }}
        >
          <Zap className="w-4 h-4" style={{ color: activeView === "energy" ? "var(--accent-warm)" : undefined }} />
        </RailBtn>

        <RailBtn
          label="Knowledge Base, Voice & MCP"
          active={activeView === "knowledge"}
          onClick={() => { onSelectView?.(activeView === "knowledge" ? "chat" : "knowledge"); setHistoryOpen(false); }}
        >
          <BookOpen className="w-4 h-4" style={{ color: activeView === "knowledge" ? "var(--accent-warm)" : undefined }} />
        </RailBtn>

        {can("users:manage") && (
          <RailBtn
            label="Users & Access"
            active={activeView === "users"}
            onClick={() => { onSelectView?.(activeView === "users" ? "chat" : "users"); setHistoryOpen(false); }}
          >
            <Users className="w-4 h-4" />
          </RailBtn>
        )}

        <RailBtn
          label="Settings & Developer Keys"
          active={activeView === "settings"}
          onClick={() => { onSelectView?.(activeView === "settings" ? "chat" : "settings"); setHistoryOpen(false); }}
        >
          <Settings className="w-4 h-4" />
        </RailBtn>

        <div className="flex-1" />

        <div className="relative mb-1">
          <button
            onClick={openAuthModal}
            title={user ? `${user.username} (${user.role}) - Click for Account` : "Sign In / Switch User"}
            className="w-8 h-8 rounded-full flex items-center justify-center font-mono font-medium text-xs transition-colors border cursor-pointer"
            style={{
              backgroundColor: user ? (isAdmin ? "var(--accent-warm)" : "var(--bg-elevated)") : "var(--bg-surface)",
              borderColor: user ? (isAdmin ? "var(--accent-warm)" : "var(--border-strong)") : "var(--border-subtle)",
              color: user ? (isAdmin ? "#FFFFFF" : "var(--text-primary)") : "var(--text-muted)",
            }}
          >
            {user ? user.username.slice(0, 2).toUpperCase() : <UserIcon className="w-4 h-4" />}
          </button>
        </div>
      </aside>

      {historyOpen && (
        <SidebarHistoryPanel
          panelWidth={panelWidth}
          sessions={sessions}
          activeSessionId={activeSessionId}
          onClose={() => setHistoryOpen(false)}
          onNewChat={() => { onNewChat(); setHistoryOpen(false); }}
          onOpenSession={(s) => { onOpenSession(s); setHistoryOpen(false); }}
          onDeleteSession={onDeleteSession}
          onDragStart={onDragStart}
        />
      )}
    </div>
  );
}
