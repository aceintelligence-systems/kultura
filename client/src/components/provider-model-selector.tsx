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
          onlineProvidersCount={onlineProvidersCount}
          totalProvidersCount={state.providers.length}
          vram={state.vram}
          canLoadModels={canLoadModels}
          isEjecting={state.isEjecting}
          onOpenHealth={state.handleOpenHealthModal}
          onUnload={state.handleUnload}
        />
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
        isCheckingHealth={state.isCheckingHealth}
        healthData={state.healthData}
        providers={state.providers}
        vram={state.vram}
        canLoadModels={canLoadModels}
        isEjecting={state.isEjecting}
        onUnload={state.handleUnload}
      />
    </>
  );
}
