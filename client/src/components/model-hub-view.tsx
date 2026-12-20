"use client";

import { useState } from "react";
import { X, Layers } from "lucide-react";
import { useAuthorization } from "@/context/authorization-context";
import { HuggingFace } from "@/components/model-brand-icon";
import { useModelHub } from "@/hooks/use-model-hub";
import { useHardware } from "@/hooks/use-hardware";
import { HubToolbar } from "./hub-toolbar";
import { HubDownloadsBanner } from "./hub-downloads-banner";
import { HubModelSkeleton, HubModelGridCard, HubModelListRow } from "./hub-model-card";
import { HubFilesDrawer } from "./hub-files-drawer";
import { ResourceDrawer } from "./resource-drawer";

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
  const { hardware, loading: hwLoading, total_vram_gb } = useHardware();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [needQuery, setNeedQuery] = useState("");
  const [semanticResults, setSemanticResults] = useState<any[] | null>(null);
  const [semanticLoading, setSemanticLoading] = useState(false);
  const hub = useModelHub(
    initialProvider,
    canDownload,
    onModelDownloaded,
    total_vram_gb,
    hardware?.ram?.free_gb
  );

  const handleNeedSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!needQuery.trim()) {
      setSemanticResults(null);
      return;
    }
    setSemanticLoading(true);
    try {
      const res = await fetch("/api/hub/semantic-search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: needQuery, models: hub.models }),
      });
      if (res.ok) {
        const data = await res.json();
        setSemanticResults(data.results || []);
        if (data.detected_category) {
          hub.setSelectedCategory(data.detected_category);
        }
        hub.selectFilter("fits_vram");
      }
    } catch {
      // fallback: keep existing grid
    } finally {
      setSemanticLoading(false);
    }
  };

  const displayedModels = semanticResults ?? hub.filteredModels;
  const hiddenCount = Math.max(0, hub.models.length - displayedModels.length);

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
        onSelectFilter={(id) => {
          if (id === "fits_vram") {
            setDrawerOpen(true);
          }
          hub.selectFilter(id);
        }}
        sort={hub.sort}
        onChangeSort={hub.setSort}
        viewMode={hub.viewMode}
        onChangeViewMode={hub.handleViewModeChange}
        selectedCategory={hub.selectedCategory}
        onSelectCategory={hub.setSelectedCategory}
        totalVramGb={total_vram_gb}
        hwLoading={hwLoading}
      />

      <div className="flex-1 overflow-y-auto p-6 min-h-0 space-y-4">
        <form onSubmit={handleNeedSubmit} className="flex items-center gap-2">
          <input
            type="text"
            value={needQuery}
            onChange={(e) => {
              setNeedQuery(e.target.value);
              if (!e.target.value.trim()) setSemanticResults(null);
            }}
            placeholder="e.g. small Hindi summarization model that runs on 4GB VRAM, or: text-to-speech under 1GB"
            aria-label="Describe what you need"
            className="flex-1 px-3.5 py-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-warm)]"
          />
          <button
            type="submit"
            disabled={semanticLoading}
            className="px-4 py-2 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] text-xs font-medium hover:opacity-90 disabled:opacity-60 cursor-pointer shrink-0"
          >
            {semanticLoading ? "Searching…" : "Find Models"}
          </button>
          {semanticResults !== null && (
            <button
              type="button"
              onClick={() => {
                setNeedQuery("");
                setSemanticResults(null);
              }}
              className="px-3 py-2 rounded-xl border border-[var(--border-subtle)] text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              Reset
            </button>
          )}
        </form>

        {hiddenCount > 0 && (
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)] px-1">
            <span>
              {displayedModels.length} shown · {hiddenCount} models hidden —{" "}
              <button
                type="button"
                onClick={() => {
                  setSemanticResults(null);
                  hub.selectFilter("all");
                }}
                className="underline text-[var(--accent-warm)] hover:opacity-80 cursor-pointer"
              >
                show all
              </button>
            </span>
          </div>
        )}

        {hub.isLoading ? (
          <HubModelSkeleton viewMode={hub.viewMode} />
        ) : displayedModels.length === 0 ? (
          <div className="h-64 flex flex-col items-center justify-center gap-2 text-[var(--text-muted)]">
            <Layers className="w-8 h-8 opacity-40" />
            <p className="text-sm font-medium text-[var(--text-secondary)]">No matches — try broader terms</p>
            <button
              type="button"
              onClick={() => {
                setNeedQuery("");
                setSemanticResults(null);
                hub.selectFilter("all");
              }}
              className="text-xs underline text-[var(--accent-warm)] cursor-pointer"
            >
              show all models
            </button>
          </div>
        ) : hub.viewMode === "grid" ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {displayedModels.map((m) => (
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

      <ResourceDrawer
        open={drawerOpen}
        hardware={hardware}
        onClose={() => setDrawerOpen(false)}
        onApplyVramFilter={() => hub.selectFilter("fits_vram")}
      />
    </div>
  );
}
