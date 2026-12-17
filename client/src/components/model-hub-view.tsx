"use client";

import { X, Layers } from "lucide-react";
import { useAuthorization } from "@/context/authorization-context";
import { HuggingFace } from "@/components/model-brand-icon";
import { useModelHub } from "@/hooks/use-model-hub";
import { HubToolbar } from "./hub-toolbar";
import { HubDownloadsBanner } from "./hub-downloads-banner";
import { HubModelSkeleton, HubModelGridCard, HubModelListRow } from "./hub-model-card";
import { HubFilesDrawer } from "./hub-files-drawer";

interface ModelHubViewProps {
  initialProvider?: string;
  onModelDownloaded?: () => void;
  onClose?: () => void;
}

export function ModelHubView({
  initialProvider = "ollama",
  onModelDownloaded,
  onClose,
}: ModelHubViewProps) {
  const { can } = useAuthorization();
  const canDownload = can("models:download");
  const hub = useModelHub(initialProvider, canDownload, onModelDownloaded);

  return (
    <div className="flex flex-col flex-1 h-full min-h-0 bg-[var(--bg-canvas)] text-[var(--text-primary)] overflow-hidden">
      <div className="px-6 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between flex-shrink-0 bg-[var(--bg-shell)]">
        <div className="flex items-center gap-3.5">
          <div className="w-9 h-9 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0">
            <HuggingFace.Color size={22} />
          </div>
          <div>
            <span className="editorial-eyebrow">Multi-Modal Ecosystem</span>
            <h1 className="editorial-display text-2xl mt-0.5">Hugging Face Model Hub</h1>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Discover LLMs, Code, Vision, Audio &amp; Video models (GGUF, Safetensors, Diffusers, ONNX) with VRAM fit estimates.
            </p>
          </div>
        </div>

        {onClose && (
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
            title="Back to Chat"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <HubToolbar
        query={hub.query}
        onChangeQuery={hub.setQuery}
        filteredCount={hub.filteredModels.length}
        activeFilter={hub.activeFilter}
        onSelectFilter={hub.selectFilter}
        sort={hub.sort}
        onChangeSort={hub.setSort}
        viewMode={hub.viewMode}
        onChangeViewMode={hub.handleViewModeChange}
        selectedCategory={hub.selectedCategory}
        onSelectCategory={hub.setSelectedCategory}
      />

      <div className="flex-1 overflow-y-auto p-6 min-h-0">
        {hub.isLoading ? (
          <HubModelSkeleton viewMode={hub.viewMode} />
        ) : hub.filteredModels.length === 0 ? (
          <div className="h-64 flex flex-col items-center justify-center gap-2 text-[var(--text-muted)]">
            <Layers className="w-8 h-8 opacity-40" />
            <p className="text-sm font-medium text-[var(--text-secondary)]">No models matched your filter</p>
            <p className="text-xs">Try &quot;All Models&quot; or search &quot;Qwen&quot;, &quot;FLUX&quot;, &quot;Whisper&quot;, or &quot;Wan2.1&quot;.</p>
          </div>
        ) : hub.viewMode === "grid" ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {hub.filteredModels.map((m) => (
              <HubModelGridCard key={m.id} model={m} onSelect={hub.setSelectedRepoId} />
            ))}
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {hub.filteredModels.map((m) => (
              <HubModelListRow key={m.id} model={m} onSelect={hub.setSelectedRepoId} />
            ))}
          </div>
        )}
      </div>

      <HubDownloadsBanner
        activeDownloads={hub.activeDownloads}
        failedDownloads={hub.failedDownloads}
        downloadError={hub.downloadError}
        onClearDownloadError={hub.clearDownloadError}
        canDownload={canDownload}
        onCancelDownload={hub.handleCancelDownload}
      />

      <HubFilesDrawer
        selectedRepoId={hub.selectedRepoId}
        onClose={() => hub.setSelectedRepoId(null)}
        loadingFiles={hub.loadingFiles}
        modelDetails={hub.modelDetails}
        selectedModelMeta={hub.models.find((m) => m.id === hub.selectedRepoId)}
        targetProviders={hub.targetProviders}
        onChangeTargetProvider={(filename, prov) =>
          hub.setTargetProviders((p) => ({ ...p, [filename]: prov }))
        }
        initialProvider={hub.defaultProvider}
        downloads={hub.downloads}
        canDownload={canDownload}
        onDownload={hub.handleDownload}
      />
    </div>
  );
}
