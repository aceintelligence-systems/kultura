"use client";

import React from "react";
import type { ProviderStatus, ModelInfo } from "@/types/provider";
import { PROVIDERS, IconChevronDown, IconCheck } from "./provider-icons";

interface ProviderDropdownProps {
  providerRef: React.RefObject<HTMLDivElement | null>;
  isOpen: boolean;
  onToggle: () => void;
  selectedProvider: string;
  selectedLabel: string;
  statusColor: string;
  providers: ProviderStatus[];
  onSwitchProvider: (id: string) => void;
}

export function ProviderDropdown({
  providerRef,
  isOpen,
  onToggle,
  selectedProvider,
  selectedLabel,
  statusColor,
  providers,
  onSwitchProvider,
}: ProviderDropdownProps) {
  const renderOption = (opt: (typeof PROVIDERS)[number]) => {
    const pObj = providers.find((p) => p.name === opt.id);
    const provStatus = pObj?.status;
    const dotColor = provStatus === "running" ? "#10B981" : provStatus === "standby" ? "#F59E0B" : "#7A766E";
    const statusLabel = provStatus === "running" ? "Online" : provStatus === "standby" ? "Standby" : "Offline";
    const isSelected = selectedProvider === opt.id;
    const count = pObj?.models_count ?? 0;

    return (
      <button
        key={opt.id}
        type="button"
        onClick={() => onSwitchProvider(opt.id)}
        className={`w-full flex items-center justify-between px-3 py-1.5 text-left text-xs transition-colors cursor-pointer ${
          isSelected
            ? "bg-[var(--bg-elevated)] text-[var(--text-primary)] font-medium"
            : "text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]/60 hover:text-[var(--text-primary)]"
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: dotColor }} />
          <span className="truncate">{opt.label}</span>
        </div>
        <div className="flex items-center gap-1.5 text-[10px] shrink-0 font-mono">
          <span className="text-[var(--text-muted)]">{count > 0 ? `${count} m` : ""}</span>
          <span
            className={`px-1.5 py-0.5 rounded text-[9px] border ${
              provStatus === "running"
                ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/25"
                : provStatus === "standby"
                ? "bg-amber-500/10 text-amber-500 border-amber-500/25"
                : "bg-[var(--bg-elevated)] text-[var(--text-muted)] border-[var(--border-subtle)]"
            }`}
          >
            {statusLabel}
          </span>
          {isSelected && <IconCheck className="w-3 h-3 text-[var(--accent-warm)]" />}
        </div>
      </button>
    );
  };

  return (
    <div ref={providerRef} className="relative">
      <button
        type="button"
        onClick={onToggle}
        className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-[var(--text-primary)] transition-colors cursor-pointer"
      >
        <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: statusColor }} />
        <span className="font-medium">{selectedLabel}</span>
        <IconChevronDown className={`w-3 h-3 text-[var(--text-muted)] transition-transform ${isOpen ? "rotate-180" : ""}`} />
      </button>

      {isOpen && (
        <div className="absolute left-0 top-full mt-1.5 w-64 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] py-1.5 z-50">
          <div className="px-3 py-1 text-[10px] font-mono uppercase tracking-[0.1em] text-[var(--text-muted)] border-b border-[var(--border-subtle)] mb-1 flex items-center justify-between">
            <span>Built-in Docker Engines</span>
            <span className="text-[9px] font-sans">Self-Contained</span>
          </div>
          {PROVIDERS.filter((p) => p.type === "docker").map(renderOption)}

          <div className="px-3 pt-2 pb-1 text-[10px] font-mono uppercase tracking-[0.1em] text-[var(--text-muted)] border-t border-[var(--border-subtle)] mt-1.5 mb-1 flex items-center justify-between">
            <span>External Bridges</span>
            <span className="text-[9px] font-sans">Optional Host</span>
          </div>
          {PROVIDERS.filter((p) => p.type === "external").map(renderOption)}
        </div>
      )}
    </div>
  );
}

interface ModelDropdownProps {
  modelRef: React.RefObject<HTMLDivElement | null>;
  isOpen: boolean;
  onToggle: () => void;
  isProviderOffline: boolean;
  selectedModel: string;
  selectedProvider: string;
  selectedLabel: string;
  currentProviderObj?: ProviderStatus;
  models: ModelInfo[];
  onSwitchModel: (name: string) => void;
  onCloseAndOpenHub: () => void;
}

export function ModelDropdown({
  modelRef,
  isOpen,
  onToggle,
  isProviderOffline,
  selectedModel,
  selectedProvider,
  selectedLabel,
  currentProviderObj,
  models,
  onSwitchModel,
  onCloseAndOpenHub,
}: ModelDropdownProps) {
  return (
    <div ref={modelRef} className="relative">
      <button
        type="button"
        onClick={onToggle}
        className={`flex items-center gap-2 px-3 py-1.5 rounded-full border transition-colors max-w-[240px] cursor-pointer ${
          isProviderOffline
            ? "bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-muted)]"
            : "bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] border-[var(--border-strong)] text-[var(--text-primary)]"
        }`}
      >
        <span className="truncate font-mono text-[11px]">
          {isProviderOffline ? "Provider offline" : selectedModel || "No models available"}
        </span>
        <IconChevronDown className={`w-3 h-3 text-[var(--text-muted)] shrink-0 transition-transform ${isOpen ? "rotate-180" : ""}`} />
      </button>

      {isOpen && (
        <div className="absolute left-0 top-full mt-1.5 w-64 max-h-64 overflow-y-auto rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] py-1.5 z-50">
          {isProviderOffline ? (
            <div className="px-3 py-2.5 text-xs text-[var(--text-muted)]">
              <p className="text-[var(--text-primary)] font-medium">
                {currentProviderObj?.display_name || selectedLabel} is offline
              </p>
              {PROVIDERS.find((p) => p.id === selectedProvider)?.type === "external" ? (
                <p className="text-[11px] mt-1 leading-relaxed">
                  Optional desktop bridge. For self-contained inference in Docker, choose <strong>Ollama</strong> or <strong>llama.cpp</strong>.
                </p>
              ) : (
                <p className="text-[11px] mt-1 leading-relaxed">
                  Start the Docker container or check health to detect models.
                </p>
              )}
            </div>
          ) : models.length > 0 ? (
            models.map((m) => {
              const mName = m.name || m.id;
              const isSelected = selectedModel === mName;
              return (
                <button
                  key={m.id || mName}
                  type="button"
                  onClick={() => onSwitchModel(mName)}
                  className={`w-full flex items-center justify-between px-3 py-1.5 text-left text-xs transition-colors cursor-pointer ${
                    isSelected
                      ? "bg-[var(--bg-elevated)] text-[var(--text-primary)] font-medium"
                      : "text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]/60 hover:text-[var(--text-primary)]"
                  }`}
                >
                  <span className="truncate pr-2 font-mono text-[11px]">{mName}</span>
                  {isSelected && <IconCheck className="w-3 h-3 text-[var(--accent-warm)] shrink-0" />}
                </button>
              );
            })
          ) : (
            <div className="px-3 py-2.5 text-xs text-[var(--text-muted)] flex flex-col gap-1.5">
              <span className="text-[var(--text-secondary)]">No local models detected</span>
              <button
                type="button"
                onClick={onCloseAndOpenHub}
                className="inline-flex items-center gap-1 text-[var(--accent-warm)] hover:underline font-medium text-[11px] mt-0.5 cursor-pointer"
              >
                <span>Open Model Hub &rarr;</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
