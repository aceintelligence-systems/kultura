"use client";

import React from "react";
import type { ProviderLifecycleEvent, ProviderStatus } from "@/types/provider";
import { PROVIDERS, IconChevronDown, IconCheck } from "./provider-icons";
import { LiquidFillPill } from "./liquid-fill-pill";

export { ModelDropdown } from "./model-dropdown";

interface ProviderDropdownProps {
  providerRef: React.RefObject<HTMLDivElement | null>;
  isOpen: boolean;
  onToggle: () => void;
  selectedProvider: string;
  selectedLabel: string;
  statusColor: string;
  providers: ProviderStatus[];
  eventsByProvider?: Record<string, ProviderLifecycleEvent>;
  canManageProviders?: boolean;
  canLoadModels?: boolean;
  onSwitchProvider: (id: string) => void;
  onToggleProviderPower?: (providerObj?: ProviderStatus, idFallback?: string) => void;
}

function formatUptime(secs?: number | null): string | null {
  if (secs == null || secs < 0) return null;
  if (secs < 60) return `${secs}s`;
  const mins = Math.floor(secs / 60);
  if (mins < 60) return `${mins} m`;
  return `${Math.floor(mins / 60)}h`;
}

export function ProviderDropdown({
  providerRef,
  isOpen,
  onToggle,
  selectedProvider,
  selectedLabel,
  statusColor,
  providers,
  eventsByProvider = {},
  canManageProviders = false,
  canLoadModels = false,
  onSwitchProvider,
  onToggleProviderPower,
}: ProviderDropdownProps) {
  const resolveLiveState = (optId: string) => {
    const pObj = providers.find((p) => p.name === optId);
    const ev = eventsByProvider[optId];
    const state =
      ev?.lifecycle_state ||
      pObj?.lifecycle_state ||
      (pObj?.status === "running" ? "online" : "offline");
    const progress = ev?.progress ?? pObj?.boot_progress ?? (state === "online" ? 100 : 0);
    const error = ev?.error ?? pObj?.last_error ?? null;
    const uptime = ev?.uptime_seconds ?? pObj?.uptime_seconds ?? null;
    return { pObj, state, progress, error, uptime };
  };

  const selectedLive = resolveLiveState(selectedProvider);

  const renderOption = (opt: (typeof PROVIDERS)[number]) => {
    const { pObj, state, progress, error, uptime } = resolveLiveState(opt.id);
    const isDocker = opt.type === "docker";
    const isBusy = state === "starting" || state === "stopping";
    const isOnline = state === "online";
    const isSelected = selectedProvider === opt.id;
    const allowedToggle = isDocker ? canManageProviders : canLoadModels;
    const dotColor = isOnline ? "#10B981" : isBusy ? "#F59E0B" : state === "error" ? "#EF4444" : "#7A766E";
    const uptimeLabel = isOnline ? formatUptime(uptime) : null;
    const switchLabel = isOnline ? "ON" : isBusy ? (state === "stopping" ? "..." : `${progress}%`) : "OFF";

    return (
      <div key={opt.id} className="px-1.5 py-0.5">
        <div
          className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-left text-xs transition-colors ${
            isSelected
              ? "bg-[var(--bg-elevated)] text-[var(--text-primary)] font-medium"
              : "text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]/60 hover:text-[var(--text-primary)]"
          }`}
        >
          <button
            type="button"
            onClick={() => onSwitchProvider(opt.id)}
            className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
          >
            <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: dotColor }} />
            <span className="truncate">{opt.label}</span>
            {uptimeLabel && (
              <span className="text-[10px] font-mono text-[var(--text-muted)] shrink-0">
                {uptimeLabel}
              </span>
            )}
            {isSelected && <IconCheck className="w-3 h-3 text-[var(--accent-warm)] shrink-0" />}
          </button>

          <LiquidFillPill
            progress={progress}
            status={state}
            label={switchLabel}
            compact
            disabled={!allowedToggle || isBusy}
            onClick={(e) => {
              e.stopPropagation();
              onToggleProviderPower?.(pObj, opt.id);
            }}
            title={
              !allowedToggle
                ? isDocker
                  ? "Requires providers:manage permission"
                  : "Requires models:load permission"
                : isOnline
                  ? `Stop ${opt.label}`
                  : `Start ${opt.label}`
            }
          />
        </div>
        {error && !isDocker && (
          <p className="px-2.5 pb-1 text-[10px] text-[var(--text-muted)] leading-snug">{error}</p>
        )}
      </div>
    );
  };

  return (
    <div ref={providerRef} className="relative">
      <button
        type="button"
        onClick={onToggle}
        className="flex items-center gap-2 px-3 py-1 rounded-full bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-[var(--text-primary)] transition-colors cursor-pointer"
      >
        <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: statusColor }} />
        <span className="font-medium">{selectedLabel}</span>
        {selectedLive.state === "starting" && (
          <LiquidFillPill progress={selectedLive.progress} status={selectedLive.state} label={`${selectedLive.progress}%`} compact />
        )}
        <IconChevronDown className={`w-3 h-3 text-[var(--text-muted)] transition-transform ${isOpen ? "rotate-180" : ""}`} />
      </button>

      {isOpen && (
        <div className="absolute left-0 top-full mt-1.5 w-80 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] py-1.5 z-50 shadow-sm">
          <div className="px-3 py-1 text-[10px] font-mono uppercase tracking-[0.1em] text-[var(--text-muted)] border-b border-[var(--border-subtle)] mb-1 flex items-center justify-between">
            <span>Built-in Docker Engines</span>
            <span className="text-[9px] font-sans">Concurrent ON/OFF</span>
          </div>
          {PROVIDERS.filter((p) => p.type === "docker").map(renderOption)}

          <div className="px-3 pt-2 pb-1 text-[10px] font-mono uppercase tracking-[0.1em] text-[var(--text-muted)] border-t border-[var(--border-subtle)] mt-1.5 mb-1 flex items-center justify-between">
            <span>External Bridges</span>
            <span className="text-[9px] font-sans">Host Ports</span>
          </div>
          {PROVIDERS.filter((p) => p.type === "external").map(renderOption)}
        </div>
      )}
    </div>
  );
}
