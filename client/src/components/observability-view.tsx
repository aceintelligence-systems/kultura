"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  fetchObservabilityOverview,
  fetchObservabilityTraces,
  fetchObservabilityUserStats,
  toggleUserStatusApi,
} from "@/lib/api";
import type { ObservabilityOverview, RequestTrace, UserObservabilityStat } from "@/types/observability";
import { WINDOW_60M, REFRESH_10S, REFRESH_OFF } from "@/lib/constants";
import { ObservabilityHeader } from "./observability-header";
import { ObservabilityKpiGrid } from "./observability-kpi-grid";
import { ObservabilityChartsAndHealth } from "./observability-charts";
import { ObservabilityTracesTable } from "./observability-traces-table";
import { ObservabilityUsersTab } from "./observability-users-tab";
import { TraceInspectorModal } from "./trace-inspector-modal";

interface ObservabilityViewProps {
  onBackToChat?: () => void;
}

export function ObservabilityView({ onBackToChat }: ObservabilityViewProps) {
  const [windowRange, setWindowRange] = useState<string>(WINDOW_60M);
  const [autoRefreshInterval, setAutoRefreshInterval] = useState<number>(REFRESH_10S);
  const [overview, setOverview] = useState<ObservabilityOverview | null>(null);
  const [traces, setTraces] = useState<RequestTrace[]>([]);
  const [userStats, setUserStats] = useState<UserObservabilityStat[]>([]);
  const [lastRefreshedAt, setLastRefreshedAt] = useState<Date>(new Date());

  const [selectedIntent, setSelectedIntent] = useState<string>("all");
  const [selectedStatus, setSelectedStatus] = useState<string>("all");
  const [inspectedTrace, setInspectedTrace] = useState<RequestTrace | null>(null);
  const [activeTab, setActiveTab] = useState<"telemetry" | "users">("telemetry");

  const loadData = useCallback(async () => {
    try {
      const [overviewData, tracesData, usersData] = await Promise.all([
        fetchObservabilityOverview(windowRange),
        fetchObservabilityTraces(
          40,
          selectedIntent === "all" ? undefined : selectedIntent,
          selectedStatus === "all" ? undefined : selectedStatus
        ),
        fetchObservabilityUserStats(),
      ]);
      setOverview(overviewData);
      setTraces(tracesData);
      setUserStats(usersData);
      setLastRefreshedAt(new Date());
    } catch (err) {
      console.error("Failed to load observability data:", err);
    }
  }, [windowRange, selectedIntent, selectedStatus]);

  useEffect(() => {
    loadData();
    if (autoRefreshInterval === REFRESH_OFF) return;
    const interval = setInterval(loadData, autoRefreshInterval);
    return () => clearInterval(interval);
  }, [loadData, autoRefreshInterval]);

  const handleToggleUserStatus = async (userId: string, currentStatus: boolean) => {
    try {
      await toggleUserStatusApi(userId, !currentStatus);
      setUserStats((prev) => prev.map((u) => (u.user_id === userId ? { ...u, is_active: !currentStatus } : u)));
    } catch (err: unknown) {
      alert(`Failed to update user access: ${err instanceof Error ? err.message : "Unknown error"}`);
    }
  };

  const handleExportJSON = () => {
    const blob = new Blob([JSON.stringify({ overview, traces, userStats }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `kultura-observability-${windowRange}-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportCSV = () => {
    if (!traces.length) return;
    const escapeCsv = (val: unknown) => {
      const str = String(val ?? "");
      return /[",\n\r]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
    };
    const headers = ["Timestamp", "Trace ID", "Model", "Intent", "Latency(ms)", "Prompt Tokens", "Completion Tokens", "Total Tokens", "Status"];
    const rows = traces.map((t) =>
      [t.created_at, t.trace_id, t.model, t.intent, t.latency_ms, t.prompt_tokens, t.completion_tokens, t.total_tokens, t.status].map(escapeCsv).join(",")
    );
    const csvContent = [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `kultura-traces-${windowRange}-${Date.now()}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col h-full overflow-y-auto bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <ObservabilityHeader
        onBackToChat={onBackToChat}
        lastRefreshedAt={lastRefreshedAt}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        userCount={userStats.length}
        windowRange={windowRange}
        onChangeWindow={setWindowRange}
        autoRefreshInterval={autoRefreshInterval}
        onChangeRefresh={setAutoRefreshInterval}
        onExportJSON={handleExportJSON}
        onExportCSV={handleExportCSV}
      />

      <main className="p-6 space-y-6 max-w-7xl mx-auto w-full">
        {activeTab === "telemetry" ? (
          <>
            <ObservabilityKpiGrid overview={overview} />
            <ObservabilityChartsAndHealth overview={overview} windowRange={windowRange} />
            <ObservabilityTracesTable
              traces={traces}
              selectedIntent={selectedIntent}
              onChangeIntent={setSelectedIntent}
              selectedStatus={selectedStatus}
              onChangeStatus={setSelectedStatus}
              onInspectTrace={setInspectedTrace}
            />
          </>
        ) : (
          <ObservabilityUsersTab userStats={userStats} onToggleUserStatus={handleToggleUserStatus} />
        )}
      </main>

      <TraceInspectorModal trace={inspectedTrace} onClose={() => setInspectedTrace(null)} />
    </div>
  );
}
