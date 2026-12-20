"use client";

import { Lock } from "lucide-react";
import type { ModelHealthReport, VramStatus } from "@/types/provider";
import { IconCheck, IconPlay, IconEject, IconSpinner, IconActivity } from "./provider-icons";

interface ModelLoadStatusProps {
  loadingStep: string | null;
  loadingMsg: string | null;
  loadElapsed: number;
  isVramLoaded: boolean;
  isRamOffloaded?: boolean;
  canLoadModels: boolean;
  canAutoStartProvider?: boolean;
  selectedModel: string;
  isProviderOffline: boolean;
  onLoadModel: () => void;
}

export function ModelLoadStatus({
  loadingStep,
  loadingMsg,
  loadElapsed,
  isVramLoaded,
  isRamOffloaded = false,
  canLoadModels,
  canAutoStartProvider = false,
  selectedModel,
  isProviderOffline,
  onLoadModel,
}: ModelLoadStatusProps) {
  if (loadingStep) {
    return (
      <div
        className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium border ${
          loadingStep === "error"
            ? "text-red-500 bg-red-500/10 border-red-500/30"
            : loadingStep === "warning"
            ? "text-amber-500 bg-amber-500/10 border-amber-500/30"
            : "text-[var(--accent-warm)] bg-[var(--bg-surface)] border-[var(--accent-warm)]"
        }`}
      >
        {loadingStep === "error" ? (
          <span className="w-1.5 h-1.5 rounded-full bg-red-500 shrink-0" />
        ) : (
          <IconSpinner className="w-3 h-3 animate-spin text-current shrink-0" />
        )}
        <span className="max-w-[260px] truncate">{loadingMsg || "Loading..."}</span>
        {loadElapsed > 0 && loadingStep !== "error" && (
          <span className="font-mono text-[10px] text-[var(--text-muted)] shrink-0">
            ({loadElapsed.toFixed(1)}s)
          </span>
        )}
      </div>
    );
  }

  if (isVramLoaded) {
    return (
      <div className="flex items-center gap-1.5">
        <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium text-emerald-700 bg-emerald-500/10 border border-emerald-500/25">
          <IconCheck className="w-3 h-3 text-emerald-600" />
          <span>{isRamOffloaded ? "Loaded in RAM (CPU)" : "Active in VRAM"}</span>
        </div>
        {canLoadModels && selectedModel && !isProviderOffline && (
          <button
            type="button"
            onClick={onLoadModel}
            title="Reload Model — reload weights into GPU VRAM (evicts only if VRAM is full)"
            className="px-2.5 py-1.5 rounded-full text-[11px] font-medium border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition cursor-pointer"
          >
            Reload Model
          </button>
        )}
      </div>
    );
  }

  if (canLoadModels) {
    const blockedOffline = isProviderOffline && !canAutoStartProvider;
    return (
      <button
        onClick={onLoadModel}
        disabled={!selectedModel || blockedOffline}
        title={
          blockedOffline
            ? "Provider is offline | turn ON the provider switch first"
            : !selectedModel
            ? "Select a model first"
            : isProviderOffline
            ? "Start provider container and load selected model into GPU VRAM"
            : "Load model into GPU VRAM (co-resides when VRAM permits, LRU evicts only if full)"
        }
        className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] hover:opacity-90 transition-opacity disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
      >
        <IconPlay className="w-2.5 h-2.5" />
        <span>Load Model</span>
      </button>
    );
  }

  return (
    <div
      title="Model loading is managed by system administrators"
      className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium text-[var(--text-muted)] bg-[var(--bg-surface)] border border-[var(--border-subtle)]"
    >
      <Lock className="w-3 h-3" />
      <span>Admin Managed</span>
    </div>
  );
}

interface VramTelemetryControlsProps {
  modelHealth: ModelHealthReport | null;
  isCheckingModelHealth: boolean;
  selectedModel: string;
  onlineProvidersCount?: number;
  totalProvidersCount?: number;
  vram: VramStatus | null;
  canLoadModels: boolean;
  isEjecting: boolean;
  onOpenHealth: () => void;
  onUnload: () => void;
}

export function VramTelemetryControls({
  modelHealth,
  isCheckingModelHealth,
  selectedModel,
  onlineProvidersCount = 0,
  totalProvidersCount = 0,
  vram,
  canLoadModels,
  isEjecting,
  onOpenHealth,
  onUnload,
}: VramTelemetryControlsProps) {
  const failedChecks = modelHealth?.checks.filter((c) => !c.passed && !c.skipped) ?? [];
  const engineSummary =
    totalProvidersCount > 0
      ? ` Engines online: ${onlineProvidersCount}/${totalProvidersCount} (on-demand).`
      : "";
  const healthTitle = modelHealth
    ? `Model readiness for ${modelHealth.model || selectedModel || "active model"}: ${modelHealth.score} checks passed${
        failedChecks.length > 0
          ? ` — failing: ${failedChecks.map((c) => c.label).join("; ")}`
          : " — all checks passed"
      }.${engineSummary} Click to inspect the 5-point checklist.`
    : `No model health report yet for ${selectedModel || "the selected model"}. Click to run the 5-point readiness checklist.${engineSummary}`;
  const scoreTone = isCheckingModelHealth && !modelHealth
    ? "text-[var(--text-muted)]"
    : modelHealth?.healthy
    ? "text-emerald-500"
    : modelHealth && modelHealth.passed >= 3
    ? "text-amber-500"
    : modelHealth
    ? "text-red-500"
    : "text-[var(--text-muted)]";

  return (
    <div className="flex items-center gap-2.5">
      <button
        type="button"
        onClick={onOpenHealth}
        title={healthTitle}
        aria-label={healthTitle}
        className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
      >
        <IconActivity className="w-3 h-3 text-[var(--accent-warm)]" />
        <span className="font-medium text-[11px]">Health</span>
        <span className={`font-mono text-[11px] flex items-center gap-1 ${scoreTone}`}>
          {isCheckingModelHealth ? (
            <>
              <IconSpinner className="w-3 h-3 animate-spin" />
              {modelHealth ? (
                <span>{modelHealth.score}</span>
              ) : (
                <span className="text-[10px] font-sans text-[var(--text-muted)]">Checking...</span>
              )}
            </>
          ) : modelHealth ? (
            <>
              <span>{modelHealth.score}</span>
              <span className="text-[10px] font-sans text-[var(--text-muted)]">
                {modelHealth.healthy ? "ready" : "issues"}
              </span>
            </>
          ) : (
            <span className="text-[10px] font-sans text-[var(--text-muted)]">Check</span>
          )}
        </span>
      </button>

      {vram && (
        <div
          className="flex items-center gap-2 text-xs text-[var(--text-muted)] bg-[var(--bg-surface)] px-3 py-1 rounded-full border border-[var(--border-subtle)]"
          title={`GPU VRAM: ${(vram.used_mb / 1024).toFixed(2)} GB used / ${(vram.total_mb / 1024).toFixed(2)} GB total (${vram.utilization_pct}%)`}
        >
          <span className="text-[11px] font-medium">VRAM</span>
          <span className="font-mono text-[var(--text-primary)]">
            {(vram.used_mb / 1024).toFixed(1)} / {(vram.total_mb / 1024).toFixed(1)} GB
          </span>
          <div className="w-12 h-1.5 bg-[var(--bg-elevated)] rounded-full overflow-hidden shrink-0">
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{
                width: `${Math.min(100, Math.max(vram.utilization_pct, 0))}%`,
                backgroundColor:
                  vram.utilization_pct > 85
                    ? "var(--accent-warm)"
                    : vram.utilization_pct > 0
                    ? "#10b981"
                    : "var(--text-muted)",
              }}
            />
          </div>
          <span className="text-[11px] font-mono">({vram.utilization_pct}%)</span>
        </div>
      )}

      {canLoadModels && (
        <button
          onClick={onUnload}
          disabled={isEjecting}
          title="Free all GPU VRAM immediately and evict active models"
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs text-[var(--text-muted)] hover:text-red-500 hover:bg-red-500/10 hover:border-red-500/25 border border-[var(--border-strong)] bg-[var(--bg-surface)] transition-colors disabled:opacity-50 cursor-pointer"
        >
          {isEjecting ? <IconSpinner className="w-3 h-3 text-red-500 animate-spin" /> : <IconEject className="w-3 h-3" />}
          <span>{isEjecting ? "Ejecting..." : "Eject VRAM"}</span>
        </button>
      )}
    </div>
  );
}
