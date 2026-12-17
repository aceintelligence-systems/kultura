"use client";

import { X, ExternalLink, RefreshCw, AlertTriangle } from "lucide-react";
import { ModelBrandIcon } from "@/components/model-brand-icon";
import type {
  HubModelSearchItem,
  HubModelDetails,
  HubModelFile,
  DownloadStatusItem,
  DownloadRequestPayload,
} from "@/types/hub";
import { HubFileRow } from "./hub-file-row";

interface HubFilesDrawerProps {
  selectedRepoId: string | null;
  onClose: () => void;
  loadingFiles: boolean;
  modelDetails: HubModelDetails | null;
  selectedModelMeta?: HubModelSearchItem;
  targetProviders: Record<string, DownloadRequestPayload["provider"]>;
  onChangeTargetProvider: (filename: string, prov: DownloadRequestPayload["provider"]) => void;
  initialProvider: DownloadRequestPayload["provider"];
  downloads: DownloadStatusItem[];
  canDownload: boolean;
  onDownload: (file: HubModelFile) => void;
}

export function HubFilesDrawer({
  selectedRepoId,
  onClose,
  loadingFiles,
  modelDetails,
  selectedModelMeta,
  targetProviders,
  onChangeTargetProvider,
  initialProvider,
  downloads,
  canDownload,
  onDownload,
}: HubFilesDrawerProps) {
  if (!selectedRepoId) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-end bg-black/35">
      <div className="relative w-full max-w-2xl h-full bg-[var(--bg-surface)] border-l border-[var(--border-subtle)] flex flex-col">
        <div className="px-6 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between flex-shrink-0 bg-[var(--bg-shell)]">
          <div className="flex items-center gap-3 min-w-0 pr-4">
            <div className="w-10 h-10 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0">
              <ModelBrandIcon modelId={selectedRepoId} size={26} />
            </div>
            <div className="min-w-0">
              <span className="editorial-eyebrow text-[var(--accent-warm)] block truncate">
                {selectedRepoId.split("/")[0]}
              </span>
              <h2 className="editorial-display text-xl truncate">
                {selectedRepoId.split("/")[1] || selectedRepoId}
              </h2>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <a
              href={`https://huggingface.co/${selectedRepoId}`}
              target="_blank"
              rel="noreferrer"
              className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors"
              title="Open on Hugging Face"
            >
              <ExternalLink className="w-4 h-4" />
            </a>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
              aria-label="Close drawer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6 min-h-0">
          {loadingFiles ? (
            <div className="h-64 flex flex-col items-center justify-center gap-3 text-[var(--text-muted)]">
              <RefreshCw className="w-6 h-6 animate-spin text-[var(--accent-warm)]" />
              <span className="text-xs font-medium">Scanning repository tree &amp; calculating VRAM fit...</span>
            </div>
          ) : !modelDetails || modelDetails.files.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center gap-3 text-[var(--text-muted)] text-center px-6">
              <div className="w-12 h-12 rounded-xl bg-amber-500/10 border border-amber-500/25 flex items-center justify-center text-amber-500 mb-1">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <p className="text-sm font-medium text-[var(--text-primary)]">
                  No downloadable model weight files found in this repository
                </p>
                <p className="text-xs text-[var(--text-secondary)] mt-1 max-w-md">
                  This repository does not contain standalone .gguf, .safetensors, .onnx, or .bin weight checkpoints in its main branch.
                </p>
              </div>
              <a
                href={`https://huggingface.co/${selectedRepoId}`}
                target="_blank"
                rel="noreferrer"
                className="mt-2 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[var(--bg-elevated)] hover:border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)] transition-colors border border-[var(--border-subtle)]"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>View on Hugging Face Hub</span>
              </a>
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="p-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
                  <span className="editorial-eyebrow block">Parameters</span>
                  <span className="text-xs font-medium text-[var(--text-primary)] font-mono mt-1 block">
                    {selectedModelMeta?.total_params_formatted ||
                      (selectedModelMeta?.param_size_b ? `${selectedModelMeta.param_size_b}B` : "Standard")}
                  </span>
                </div>
                <div className="p-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
                  <span className="editorial-eyebrow block">Architecture</span>
                  <span className="text-xs font-medium text-[var(--text-primary)] font-mono truncate block mt-1">
                    {selectedModelMeta?.architecture || "Transformer"}
                  </span>
                </div>
                <div className="p-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
                  <span className="editorial-eyebrow block">Context Window</span>
                  <span className="text-xs font-medium text-[var(--text-primary)] font-mono mt-1 block">
                    {selectedModelMeta?.context_length ? `${selectedModelMeta.context_length.toLocaleString()} ctx` : "Standard"}
                  </span>
                </div>
                <div className="p-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
                  <span className="editorial-eyebrow block">Ecosystem</span>
                  <span className="text-xs font-medium text-[var(--accent-warm)] font-mono mt-1 block">
                    {modelDetails?.weights_format || selectedModelMeta?.weights_format || "GGUF"} Weights
                  </span>
                </div>
              </div>

              <div className="p-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)]">
                <span className="font-medium text-[var(--text-primary)]">Hardware Probing:</span>{" "}
                Fit badges account for model weights + 15% KV-cache overhead against your host GPU. Models exceeding 4 GB remain downloadable for CPU/RAM offload.
              </div>

              <div className="border border-[var(--border-subtle)] rounded-xl overflow-hidden bg-[var(--bg-canvas)]">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[var(--bg-elevated)] text-[var(--text-muted)] border-b border-[var(--border-subtle)]">
                    <tr>
                      <th className="py-2.5 px-3 font-medium">Format / Quant</th>
                      <th className="py-2.5 px-3 font-medium">File Size</th>
                      <th className="py-2.5 px-3 font-medium">VRAM Fit</th>
                      <th className="py-2.5 px-3 font-medium">Target Provider</th>
                      <th className="py-2.5 px-3 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {modelDetails.files.map((f) => (
                      <HubFileRow
                        key={f.filename}
                        repoId={selectedRepoId}
                        file={f}
                        provider={targetProviders[f.filename] || initialProvider}
                        onChangeProvider={onChangeTargetProvider}
                        downloads={downloads}
                        canDownload={canDownload}
                        onDownload={onDownload}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
