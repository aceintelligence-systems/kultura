"use client";

import React from "react";
import type { ProviderStatus, ModelInfo } from "@/types/provider";
import { PROVIDERS, IconChevronDown, IconCheck } from "./provider-icons";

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
  loadedModelsForProvider?: string[];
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
  loadedModelsForProvider = [],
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
          {selectedModel || (isProviderOffline ? "Provider offline" : "No models available")}
        </span>
        <IconChevronDown className={`w-3 h-3 text-[var(--text-muted)] shrink-0 transition-transform ${isOpen ? "rotate-180" : ""}`} />
      </button>

      {isOpen && (
        <div className="absolute left-0 top-full mt-1.5 w-72 max-h-64 overflow-y-auto rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] py-1.5 z-50 shadow-sm">
          {isProviderOffline && models.length === 0 ? (
            <div className="px-3 py-2.5 text-xs text-[var(--text-muted)]">
              <p className="text-[var(--text-primary)] font-medium">
                {currentProviderObj?.display_name || selectedLabel} is offline
              </p>
              {PROVIDERS.find((p) => p.id === selectedProvider)?.type === "external" ? (
                <p className="text-[11px] mt-1 leading-relaxed">
                  Optional desktop bridge. Turn on the switch in the provider selector after launching your host app.
                </p>
              ) : (
                <p className="text-[11px] mt-1 leading-relaxed">
                  Toggle {currentProviderObj?.display_name || selectedLabel} ON in the provider selector to list &amp; load models.
                </p>
              )}
            </div>
          ) : models.length > 0 ? (
            <>
              {isProviderOffline && (
                <div className="px-3 py-1 text-[10px] font-mono text-[var(--text-muted)] border-b border-[var(--border-subtle)] mb-1">
                  Offline — Load Model will auto-start
                </div>
              )}
              {models.map((m) => {
              const mName = m.name || m.id;
              const isSelected = selectedModel === mName;
              const isResident = m.is_active || loadedModelsForProvider.includes(mName);
              return (
                <button
                  key={m.id || mName}
                  type="button"
                  onClick={() => onSwitchModel(mName)}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-1.5 text-left text-xs transition-colors cursor-pointer ${
                    isSelected
                      ? "bg-[var(--bg-elevated)] text-[var(--text-primary)] font-medium"
                      : "text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]/60 hover:text-[var(--text-primary)]"
                  }`}
                >
                  <span className="truncate font-mono text-[11px]">{mName}</span>
                  <span className="flex items-center gap-1.5 shrink-0">
                    {isResident && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-mono bg-emerald-500/10 text-emerald-700 border border-emerald-500/25">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                        Loaded
                      </span>
                    )}
                    {isSelected && <IconCheck className="w-3 h-3 text-[var(--accent-warm)] shrink-0" />}
                  </span>
                </button>
              );
            })}
            </>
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
