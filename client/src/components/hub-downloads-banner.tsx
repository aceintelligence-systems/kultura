"use client";

import { AlertCircle, X } from "lucide-react";
import type { DownloadStatusItem } from "@/types/hub";
import { formatBytes } from "./hub-constants";

interface HubDownloadsBannerProps {
  activeDownloads: DownloadStatusItem[];
  failedDownloads?: DownloadStatusItem[];
  downloadError?: string | null;
  onClearDownloadError?: () => void;
  canDownload: boolean;
  onCancelDownload: (id: string) => void;
}

export function HubDownloadsBanner({
  activeDownloads,
  failedDownloads = [],
  downloadError,
  onClearDownloadError,
  canDownload,
  onCancelDownload,
}: HubDownloadsBannerProps) {
  if (activeDownloads.length === 0 && failedDownloads.length === 0 && !downloadError) return null;

  return (
    <div className="px-6 py-3.5 bg-[var(--bg-shell)] border-t border-[var(--border-subtle)] flex flex-col gap-2.5 flex-shrink-0">
      {downloadError && (
        <div className="px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/25 text-xs text-red-500 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span className="truncate">{downloadError}</span>
          </span>
          {onClearDownloadError && (
            <button
              type="button"
              onClick={onClearDownloadError}
              className="p-0.5 hover:opacity-75 cursor-pointer"
              aria-label="Dismiss download error"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {failedDownloads.length > 0 && (
        <div className="flex flex-col gap-1.5">
          {failedDownloads.map((dl) => (
            <div
              key={dl.download_id}
              className="px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/25 text-xs text-red-500 flex items-center justify-between gap-2"
            >
              <span className="flex items-center gap-2 min-w-0">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  <strong>{dl.filename}</strong> ({dl.provider}): {dl.error || "Download failed"}
                </span>
              </span>
            </div>
          ))}
        </div>
      )}

      {activeDownloads.length > 0 && (
        <>
          <div className="flex items-center justify-between text-xs font-medium text-[var(--text-secondary)]">
            <span className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-[var(--accent-warm)]" />
              Active Downloads ({activeDownloads.length})
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {activeDownloads.map((dl) => {
              const pct = dl.progress_pct || 0;
              const speed = dl.speed_mbps ? `${dl.speed_mbps.toFixed(1)} MB/s` : "";

              return (
                <div
                  key={dl.download_id}
                  className="p-3 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex items-center justify-between gap-3"
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="font-medium text-[var(--text-primary)] truncate pr-2">{dl.filename}</span>
                      <span className="text-[11px] text-[var(--accent-warm)] font-mono">
                        {pct > 0 ? `${pct}%` : "Connecting..."}
                      </span>
                    </div>

                    <div className="w-full h-1.5 bg-[var(--bg-elevated)] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[var(--accent-warm)] rounded-full transition-all duration-300"
                        style={{ width: `${Math.max(pct, 2)}%` }}
                      />
                    </div>

                    <div className="flex items-center justify-between text-[10px] text-[var(--text-muted)] font-mono mt-1.5">
                      <span>
                        {formatBytes(dl.bytes_downloaded)} / {formatBytes(dl.total_bytes)}
                      </span>
                      {speed && <span>{speed}</span>}
                      <span className="uppercase text-[9px] px-1.5 py-0.5 bg-[var(--bg-elevated)] border border-[var(--border-subtle)] rounded">
                        {dl.provider}
                      </span>
                    </div>
                  </div>

                  {canDownload && (
                    <button
                      onClick={() => onCancelDownload(dl.download_id)}
                      title="Cancel download"
                      className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-red-500 hover:bg-red-500/10 transition-colors shrink-0 cursor-pointer"
                      aria-label="Cancel download"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
