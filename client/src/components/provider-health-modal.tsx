"use client";

import type {
  ProviderStatus,
  VramStatus,
  ComprehensiveHealthStatus,
  ModelHealthReport,
} from "@/types/provider";
import { CheckCircle2, Loader2, MinusCircle, XCircle } from "lucide-react";
import { PROVIDERS, IconActivity, IconRefresh, IconX, IconEject } from "./provider-icons";

interface ProviderHealthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onRefresh: () => void;
  onRefreshModel: () => void;
  isCheckingHealth: boolean;
  isCheckingModelHealth: boolean;
  healthData: ComprehensiveHealthStatus | null;
  modelHealth: ModelHealthReport | null;
  selectedProvider: string;
  selectedModel: string;
  providers: ProviderStatus[];
  vram: VramStatus | null;
  canLoadModels: boolean;
  isEjecting: boolean;
  onUnload: () => void;
}

export function ProviderHealthModal({
  isOpen,
  onClose,
  onRefresh,
  onRefreshModel,
  isCheckingHealth,
  isCheckingModelHealth,
  healthData,
  modelHealth,
  selectedProvider,
  selectedModel,
  providers,
  vram,
  canLoadModels,
  isEjecting,
  onUnload,
}: ProviderHealthModalProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4">
      <div className="relative w-full max-w-xl rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 text-[var(--text-primary)] flex flex-col gap-4">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3.5">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--accent-warm)]">
              <IconActivity className="w-4 h-4" />
            </div>
            <div>
              <h3 className="editorial-display text-xl">Model &amp; Provider Health Check</h3>
              <p className="text-[11px] text-[var(--text-muted)]">
                5-point model readiness checklist and live engine status
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onRefresh}
              disabled={isCheckingHealth}
              className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
              title="Re-check all providers"
            >
              <IconRefresh className={`w-4 h-4 ${isCheckingHealth ? "animate-spin text-[var(--accent-warm)]" : ""}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
            >
              <IconX className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-3.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] flex flex-col gap-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-[var(--text-secondary)]">Host GPU Hardware</span>
            <span className="text-emerald-500 font-mono text-[11px]">
              {vram?.gpu_name || "Detecting GPU..."}
            </span>
          </div>
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)] font-mono">
            <span>VRAM Allocation:</span>
            <span className="text-[var(--text-primary)]">
              {vram
                ? `${(vram.used_mb / 1024).toFixed(2)} GB / ${(vram.total_mb / 1024).toFixed(2)} GB (${vram.utilization_pct}%)`
                : "Detecting..."}
            </span>
          </div>
          <div className="w-full h-1.5 bg-[var(--bg-elevated)] rounded-full overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{
                width: `${Math.min(100, Math.max(vram?.utilization_pct ?? 0, 0))}%`,
                backgroundColor: (vram?.utilization_pct ?? 0) > 85 ? "var(--accent-warm)" : "#10b981",
              }}
            />
          </div>
          {vram?.active_model && (
            <div className="text-[11px] text-[var(--accent-warm)] font-mono mt-0.5">
              Active Model in VRAM: <span className="font-medium">{vram.active_model}</span>
              {vram.active_provider ? ` (${vram.active_provider})` : ""}
            </div>
          )}
        </div>

        <div className="p-3.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-medium text-[var(--text-secondary)]">
                Model Readiness · 5-Point Checklist
              </p>
              <p className="text-[11px] font-mono text-[var(--text-muted)] mt-0.5 truncate">
                {selectedProvider} · {modelHealth?.model || selectedModel || "No model selected"}
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {modelHealth && (
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-medium border ${
                    modelHealth.healthy
                      ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/25"
                      : "bg-amber-500/10 text-amber-500 border-amber-500/25"
                  }`}
                >
                  {modelHealth.score} passed
                </span>
              )}
              <button
                type="button"
                onClick={onRefreshModel}
                disabled={isCheckingModelHealth}
                title="Re-run model readiness probe (includes 5-token smoke test)"
                className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
              >
                <IconRefresh
                  className={`w-3.5 h-3.5 ${
                    isCheckingModelHealth ? "animate-spin text-[var(--accent-warm)]" : ""
                  }`}
                />
              </button>
            </div>
          </div>

          {isCheckingModelHealth && !modelHealth ? (
            <div className="flex items-center gap-2 text-[11px] text-[var(--text-muted)] py-1">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Running readiness probe (process, residency, VRAM, template, smoke test)...</span>
            </div>
          ) : modelHealth ? (
            <ul className="flex flex-col gap-1.5">
              {modelHealth.checks.map((check) => (
                <li key={check.id} className="flex items-start gap-2 text-[11px]">
                  {check.skipped ? (
                    <MinusCircle className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0 mt-0.5" />
                  ) : check.passed ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                  ) : (
                    <XCircle className="w-3.5 h-3.5 text-red-500 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <span
                      className={
                        check.skipped
                          ? "text-[var(--text-muted)]"
                          : check.passed
                            ? "text-[var(--text-secondary)]"
                            : "text-[var(--text-primary)] font-medium"
                      }
                    >
                      {check.label}
                    </span>
                    <p className="text-[10px] font-mono text-[var(--text-muted)] break-words">
                      {check.detail}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[11px] text-[var(--text-muted)]">
              No model health report available. Select a model or refresh.
            </p>
          )}
        </div>

        <div className="flex flex-col gap-2 max-h-56 overflow-y-auto">
          <p className="text-[10px] text-[var(--text-muted)] leading-snug">
            Kultura runs one inference engine at a time to fit GPU VRAM; idle providers below stay
            on-demand and are not failures.
          </p>
          {PROVIDERS.map((opt) => {
            const liveStatus = (healthData?.providers || providers).find((p) => p.name === opt.id);
            const isRunning = liveStatus?.status === "running";
            const isStandby = liveStatus?.status === "standby";

            return (
              <div
                key={opt.id}
                className="flex items-center justify-between p-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)]"
              >
                <div className="flex items-center gap-3">
                  <div
                    className={`w-2 h-2 rounded-full ${
                      isRunning ? "bg-emerald-500" : isStandby ? "bg-amber-500" : "bg-[var(--text-muted)]"
                    }`}
                  />
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-xs text-[var(--text-primary)]">{opt.label}</span>
                      <span className="text-[10px] text-[var(--text-muted)] font-mono">Port {opt.port}</span>
                    </div>
                    <p className="text-[10px] text-[var(--text-muted)] mt-0.5">{opt.desc}</p>
                  </div>
                </div>

                <div className="text-right">
                  <span
                    className={`inline-block px-2 py-0.5 rounded text-[10px] font-medium font-mono border ${
                      isRunning
                        ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/25"
                        : isStandby
                        ? "bg-amber-500/10 text-amber-500 border-amber-500/25"
                        : "bg-[var(--bg-elevated)] text-[var(--text-muted)] border-[var(--border-subtle)]"
                    }`}
                  >
                    {isRunning ? "Online" : isStandby ? "Standby" : "Offline"}
                  </span>
                  {liveStatus && (
                    <p className="text-[10px] text-[var(--text-muted)] font-mono mt-0.5">
                      {liveStatus.models_count} model{liveStatus.models_count === 1 ? "" : "s"}
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-[var(--border-subtle)]">
          {canLoadModels ? (
            <button
              type="button"
              onClick={onUnload}
              disabled={isEjecting}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs text-red-500 bg-red-500/10 hover:bg-red-500/15 border border-red-500/25 transition-colors cursor-pointer"
            >
              <IconEject className="w-3 h-3" />
              <span>{isEjecting ? "Ejecting VRAM..." : "Eject All VRAM"}</span>
            </button>
          ) : (
            <div />
          )}

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg text-xs font-medium text-[var(--accent-primary-fg)] bg-[var(--accent-primary)] hover:opacity-90 transition-opacity cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
