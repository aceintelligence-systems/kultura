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
  refreshKey?: number;
}

export function ProviderModelSelector({
  selectedProvider,
  selectedModel,
  onSelectProvider,
  onSelectModel,
  isModelReady: _isModelReady,
  setIsModelReady,
  onOpenHub,
  refreshKey = 0,
}: Props) {
  const { can } = useAuthorization();
  const canLoadModels = can("models:load");
  const state = useProviderSelector({
    selectedProvider,
    selectedModel,
    onSelectProvider,
    onSelectModel,
    setIsModelReady,
    refreshKey,
    canLoadModels,
  });

  const currentProviderObj = state.providers.find((p) => p.name === selectedProvider);
  const isProviderOffline = currentProviderObj ? currentProviderObj.status === "offline" : false;
  const statusColor =
    currentProviderObj?.status === "running"
      ? "#10B981"
      : currentProviderObj?.status === "standby"
      ? "#F59E0B"
      : "#7A766E";
  const selectedLabel = PROVIDERS.find((p) => p.id === selectedProvider)?.label || selectedProvider;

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
            onSwitchProvider={state.handleSwitchProvider}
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
            onSwitchModel={state.handleSwitchModel}
            onCloseAndOpenHub={() => { state.setModelOpen(false); onOpenHub?.(selectedProvider); }}
          />
          <ModelLoadStatus
            loadingStep={state.loadingStep}
            loadingMsg={state.loadingMsg}
            loadElapsed={state.loadElapsed}
            isVramLoaded={state.isVramLoaded}
            canLoadModels={canLoadModels}
            selectedModel={selectedModel}
            isProviderOffline={isProviderOffline}
            onLoadModel={state.handleLoadModel}
          />
        </div>

        <VramTelemetryControls
          onlineProvidersCount={state.providers.filter((p) => p.status === "running").length}
          totalProvidersCount={state.providers.length}
          vram={state.vram}
          canLoadModels={canLoadModels}
          isEjecting={state.isEjecting}
          onOpenHealth={state.handleOpenHealthModal}
          onUnload={state.handleUnload}
        />
      </div>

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
