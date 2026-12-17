"use client";

import {
  Download,
  CheckCircle,
  AlertTriangle,
  AlertCircle,
  RefreshCw,
  Lock,
} from "lucide-react";
import type {
  HubModelFile,
  DownloadStatusItem,
  DownloadRequestPayload,
} from "@/types/hub";
import { PROVIDER_OPTIONS } from "./hub-constants";

interface HubFileRowProps {
  repoId: string;
  file: HubModelFile;
  provider: DownloadRequestPayload["provider"];
  onChangeProvider: (filename: string, prov: DownloadRequestPayload["provider"]) => void;
  downloads: DownloadStatusItem[];
  canDownload: boolean;
  onDownload: (file: HubModelFile) => void;
}

export function HubFileRow({
  repoId,
  file: f,
  provider,
  onChangeProvider,
  downloads,
  canDownload,
  onDownload,
}: HubFileRowProps) {
  const matchesRepoAndFile = (d: DownloadStatusItem) =>
    d.filename === f.filename && (!d.repo_id || d.repo_id === repoId);

  const activeDl = downloads.find(
    (d) =>
      matchesRepoAndFile(d) &&
      (d.status === "downloading" || d.status === "pending")
  );
  const isCompleted = downloads.some(
    (d) => matchesRepoAndFile(d) && d.status === "completed"
  );
  const failedDl = !activeDl && !isCompleted
    ? downloads.find((d) => matchesRepoAndFile(d) && d.status === "failed")
    : undefined;

  return (
    <tr className="hover:bg-[var(--bg-elevated)]/40 transition-colors">
      <td className="py-3 px-3">
        <span className="font-medium text-[var(--text-primary)] font-mono">{f.quant}</span>
        <p className="text-[10px] text-[var(--text-muted)] truncate max-w-[130px]" title={f.filename}>
          {f.filename}
        </p>
      </td>

      <td className="py-3 px-3 font-mono text-[var(--text-secondary)]">{f.size_formatted}</td>

      <td className="py-3 px-3">
        {f.vram_fit === "fits" ? (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-500 border border-emerald-500/25 text-[11px] font-medium">
            <CheckCircle className="w-3 h-3 shrink-0" />
            Fits GPU
          </span>
        ) : f.vram_fit === "tight" ? (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/10 text-amber-500 border border-amber-500/25 text-[11px] font-medium">
            <AlertCircle className="w-3 h-3 shrink-0" />
            Tight / Offload
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-500/10 text-red-500 border border-red-500/25 text-[11px] font-medium">
            <AlertTriangle className="w-3 h-3 shrink-0" />
            Exceeds VRAM
          </span>
        )}
      </td>

      <td className="py-3 px-3">
        <select
          value={provider}
          onChange={(e) =>
            onChangeProvider(f.filename, e.target.value as DownloadRequestPayload["provider"])
          }
          className="bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-lg px-2.5 py-1 text-[11px] text-[var(--text-primary)] font-medium focus:outline-none focus:border-[var(--accent-warm)] cursor-pointer"
        >
          {PROVIDER_OPTIONS.map((p) => (
            <option key={p.id} value={p.id} className="bg-[var(--bg-surface)]">
              {p.label}
            </option>
          ))}
        </select>
      </td>

      <td className="py-3 px-3 text-right">
        {isCompleted ? (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-emerald-500 bg-emerald-500/10 border border-emerald-500/25 text-xs font-medium">
            <CheckCircle className="w-3.5 h-3.5" />
            Ready
          </span>
        ) : activeDl ? (
          <div className="flex flex-col items-end gap-1">
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[var(--bg-elevated)] text-[var(--accent-warm)] border border-[var(--border-subtle)] text-[11px] font-medium font-mono">
              <RefreshCw className="w-3 h-3 animate-spin" />
              {activeDl.progress_pct > 0 ? `${activeDl.progress_pct}%` : "Connecting..."}
            </span>
            <div className="w-24 h-1.5 bg-[var(--bg-elevated)] rounded-full overflow-hidden">
              <div
                className="h-full bg-[var(--accent-warm)] rounded-full transition-all duration-300"
                style={{ width: `${Math.max(activeDl.progress_pct, 4)}%` }}
              />
            </div>
          </div>
        ) : canDownload ? (
          <div className="flex flex-col items-end gap-1">
            {failedDl && (
              <span
                className="text-[10px] text-red-500 max-w-[140px] truncate"
                title={failedDl.error || "Download failed"}
              >
                {failedDl.error || "Download failed"}
              </span>
            )}
            <button
              onClick={() => onDownload(f)}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] hover:opacity-90 text-xs font-medium transition-opacity cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{failedDl ? "Retry" : "Download"}</span>
            </button>
          </div>
        ) : (
          <button
            disabled
            aria-disabled="true"
            title="Admin privileges required to download models"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-muted)] cursor-not-allowed opacity-70"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Admin Only</span>
          </button>
        )}
      </td>
    </tr>
  );
}
