"use client";

import { useAuthorization } from "@/context/authorization-context";
import { useProviderSelector } from "@/hooks/use-provider-selector";
import { PROVIDERS } from "./provider-icons";
import { ProviderDropdown, ModelDropdown } from "./provider-dropdowns";
import { ModelLoadStatus, VramTelemetryControls } from "./vram-status-controls";
import { ProviderHealthModal } from "./provider-health-modal";

interface Props {
  selectedProvider: string;
  selectedModel: string;
  onSelectProvider: (provider: string) => void;
  onSelectModel: (model: string) => void;
  isModelReady: boolean;
  setIsModelReady: (ready: boolean) => void;
  onOpenHub?: (provider?: string) => void;
  onModelsChange?: (models: import("@/types/provider").ModelInfo[]) => void;
  refreshKey?: number;
  isGenerating?: boolean;
  enabled?: boolean;
  lastAssistant?: { provider?: string; model?: string } | null;
}

export function ProviderModelSelector({
  selectedProvider,
  selectedModel,
  onSelectProvider,
  onSelectModel,
  isModelReady: _isModelReady,
  setIsModelReady,
  onOpenHub,
  onModelsChange,
  refreshKey = 0,
  isGenerating = false,
  enabled = true,
  lastAssistant = null,
}: Props) {
  const { can } = useAuthorization();
  const canLoadModels = can("models:load");
  const canManageProviders = can("providers:manage");
  const state = useProviderSelector({
    selectedProvider,
    selectedModel,
    onSelectProvider,
    onSelectModel,
    setIsModelReady,
    refreshKey,
    canLoadModels,
    canManageProviders,
    onModelsChange,
    isGenerating,
    enabled,
  });

  const currentProviderObj = state.providers.find((p) => p.name === selectedProvider);
  const liveSelectedState =
    state.eventsByProvider[selectedProvider]?.lifecycle_state ||
    currentProviderObj?.lifecycle_state ||
    (currentProviderObj?.status === "running" ? "online" : "offline");
  const isProviderOffline = liveSelectedState !== "online";
  const statusColor =
    liveSelectedState === "online"
      ? "#10B981"
      : liveSelectedState === "starting" || liveSelectedState === "stopping"
        ? "#F59E0B"
        : liveSelectedState === "error"
          ? "#EF4444"
          : "#7A766E";
  const selectedLabel = PROVIDERS.find((p) => p.id === selectedProvider)?.label || selectedProvider;
  const loadedModelsForProvider = (state.vram?.loaded_models || [])
    .filter((m) => m.provider === selectedProvider)
    .map((m) => m.model);
  const onlineProvidersCount = Math.max(
    state.providers.filter((p) => p.status === "running").length,
    isGenerating || state.isVramLoaded ? 1 : 0
  );
  const currentModelHealth =
    state.modelHealth &&
    state.modelHealth.provider === selectedProvider &&
    state.modelHealth.model === selectedModel
      ? state.modelHealth
      : null;
  const isLoadingNotice = Boolean(state.loadingStep && state.loadingStep !== "ready");
  const isLoadError = state.loadingStep === "error";
  const isLoadWarning = state.loadingStep === "warning";

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-shell)] text-xs select-none">
        <div className="flex items-center gap-2">
          <ProviderDropdown
            providerRef={state.providerRef}
            isOpen={state.providerOpen}
            onToggle={() => { state.setProviderOpen((p) => !p); state.setModelOpen(false); }}
            selectedProvider={selectedProvider}
            selectedLabel={selectedLabel}
            statusColor={statusColor}
            providers={state.providers}
            eventsByProvider={state.eventsByProvider}
            canManageProviders={canManageProviders}
            canLoadModels={canLoadModels}
            onSwitchProvider={state.handleSwitchProvider}
            onToggleProviderPower={state.toggleProvider}
          />
          <ModelDropdown
            modelRef={state.modelRef}
            isOpen={state.modelOpen}
            onToggle={() => { state.setModelOpen((p) => !p); state.setProviderOpen(false); }}
            isProviderOffline={isProviderOffline}
            selectedModel={selectedModel}
            selectedProvider={selectedProvider}
            selectedLabel={selectedLabel}
            currentProviderObj={currentProviderObj}
            models={state.models}
            loadedModelsForProvider={loadedModelsForProvider}
            onSwitchModel={state.handleSwitchModel}
            onCloseAndOpenHub={() => { state.setModelOpen(false); onOpenHub?.(selectedProvider); }}
          />
          <ModelLoadStatus
            loadingStep={state.loadingStep}
            loadingMsg={state.loadingMsg}
            loadElapsed={state.loadElapsed}
            isVramLoaded={state.isVramLoaded}
            isRamOffloaded={state.isRamOffloaded}
            canLoadModels={canLoadModels}
            canAutoStartProvider={Boolean(currentProviderObj?.is_container && canManageProviders)}
            selectedModel={selectedModel}
            isProviderOffline={isProviderOffline}
            onLoadModel={state.handleLoadModel}
          />
        </div>

        <VramTelemetryControls
          modelHealth={currentModelHealth}
          isCheckingModelHealth={state.isCheckingModelHealth}
          selectedModel={selectedModel}
          onlineProvidersCount={onlineProvidersCount}
          totalProvidersCount={state.providers.length}
          vram={state.vram}
          canLoadModels={canLoadModels}
          isEjecting={state.isEjecting}
          onOpenHealth={state.handleOpenHealthModal}
          onUnload={state.handleUnload}
        />
      </div>

      {isLoadingNotice && (
        <div
          role="status"
          aria-live="polite"
          className={`px-4 py-2 border-b flex flex-col gap-1.5 ${
            isLoadError
              ? "bg-red-500/10 border-red-500/25 text-red-500"
              : isLoadWarning
              ? "bg-amber-500/10 border-amber-500/25 text-amber-600"
              : "bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-primary)]"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              {!isLoadError && (
                <span className="inline-flex w-3.5 h-3.5 rounded-full border-2 border-current border-t-transparent animate-spin shrink-0" />
              )}
              <span className="font-medium truncate">
                {state.loadingMsg ||
                  (isLoadError
                    ? `Failed to load ${selectedModel || "model"}`
                    : `Loading ${selectedModel || "model"}...`)}
              </span>
            </div>
            <span className="text-[10px] font-mono text-[var(--text-muted)] shrink-0">
              {isLoadError
                ? "Check provider health for details"
                : `~15s first load · ${state.loadElapsed.toFixed(1)}s elapsed`}
            </span>
          </div>
          {!isLoadError && (
            <div className="w-full h-1 rounded-full bg-[var(--bg-elevated)] overflow-hidden">
              <div className="h-full w-1/3 rounded-full bg-[var(--accent-warm)] animate-pulse" />
            </div>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[11px] font-mono">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="text-[var(--text-muted)]">Currently using:</span>
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)] font-medium min-w-0">
            <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: statusColor }} />
            <span className="truncate">
              {selectedLabel} · {selectedModel || "No model selected"}
            </span>
          </span>
          {selectedModel && !state.isVramLoaded && !isProviderOffline && !isLoadingNotice && (
            <span className="font-sans text-[10px] text-amber-500">
              not loaded in VRAM yet — {canLoadModels ? "load it before sending" : "ask an admin to load it"}
            </span>
          )}
        </div>
        {lastAssistant?.model && (
          <span
            className="text-[var(--text-muted)] truncate"
            title="Model that generated the latest assistant response"
          >
            Last response:{" "}
            <strong className="text-[var(--text-secondary)] font-medium">
              {lastAssistant.provider ? `${lastAssistant.provider} · ` : ""}
              {lastAssistant.model}
            </strong>
          </span>
        )}
      </div>

      {state.lruNotice && (
        <div className="px-4 py-1.5 bg-amber-50 border-b border-amber-200 text-amber-800 text-[11px] font-medium flex items-center justify-between gap-2">
          <span>{state.lruNotice}</span>
          <button type="button" onClick={state.dismissLruNotice} className="underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      <ProviderHealthModal
        isOpen={state.healthModalOpen}
        onClose={() => state.setHealthModalOpen(false)}
        onRefresh={state.handleRefreshHealth}
        onRefreshModel={() => {
          void state.checkModelHealth(true);
        }}
        isCheckingHealth={state.isCheckingHealth}
        isCheckingModelHealth={state.isCheckingModelHealth}
        healthData={state.healthData}
        modelHealth={currentModelHealth}
        selectedProvider={selectedProvider}
        selectedModel={selectedModel}
        providers={state.providers}
        vram={state.vram}
        canLoadModels={canLoadModels}
        isEjecting={state.isEjecting}
        onUnload={state.handleUnload}
      />
    </>
  );
}
