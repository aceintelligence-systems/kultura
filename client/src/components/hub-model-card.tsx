"use client";

import { ChevronDown, ChevronRight } from "lucide-react";
import { ModelBrandIcon } from "@/components/model-brand-icon";
import type { HubModelSearchItem } from "@/types/hub";
import { formatCount } from "./hub-constants";

export function HubModelSkeleton({ viewMode }: { viewMode: "grid" | "list" }) {
  if (viewMode === "grid") {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {Array.from({ length: 6 }).map((_, i) => (
          <div
            key={i}
            className="p-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] animate-pulse space-y-4"
          >
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-[var(--bg-elevated)] shrink-0" />
              <div className="flex-1 space-y-2">
                <div className="h-3 bg-[var(--bg-elevated)] rounded w-1/3" />
                <div className="h-4 bg-[var(--bg-elevated)] rounded w-3/4" />
              </div>
            </div>
            <div className="flex gap-2">
              <div className="h-4 bg-[var(--bg-elevated)] rounded w-12" />
              <div className="h-4 bg-[var(--bg-elevated)] rounded w-16" />
            </div>
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      {Array.from({ length: 6 }).map((_, i) => (
        <div
          key={i}
          className="flex items-center justify-between p-3.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] animate-pulse"
        >
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-[var(--bg-elevated)] shrink-0" />
            <div className="space-y-1.5">
              <div className="h-4 bg-[var(--bg-elevated)] rounded w-36" />
              <div className="h-3 bg-[var(--bg-elevated)] rounded w-20" />
            </div>
          </div>
          <div className="h-4 bg-[var(--bg-elevated)] rounded w-20" />
        </div>
      ))}
    </div>
  );
}

function getVramBadge(m: HubModelSearchItem): {
  label: string;
  classes: string;
} {
  const fmt = m.weights_format || "GGUF";
  const estGb =
    m.estimated_vram_gb ??
    (m.param_size_b !== undefined && m.param_size_b !== null
      ? Math.round(m.param_size_b * (fmt === "GGUF" ? 0.72 : 2.1) * 10) / 10
      : null);
  const tier =
    m.vram_tier ||
    (estGb === null ? "tight" : estGb <= 3.6 ? "fits" : estGb <= 5.4 ? "tight" : "exceeds");
  const sizeSuffix = estGb !== null ? ` (${estGb.toFixed(1)} GB)` : "";

  if (tier === "fits") {
    return {
      label: `Fits VRAM${sizeSuffix}`,
      classes: "bg-emerald-50 text-emerald-700 border-emerald-200",
    };
  }
  if (tier === "tight") {
    return {
      label: `CPU Offload / Tight${sizeSuffix}`,
      classes: "bg-amber-50 text-amber-800 border-amber-200",
    };
  }
  return {
    label: `Exceeds 4 GB VRAM${sizeSuffix} — Downloadable`,
    classes: "bg-[#F2F0EC] text-[#6B6B6B] border-[#E6E4DF]",
  };
}

export function HubModelGridCard({ model: m, onSelect }: { model: HubModelSearchItem; onSelect: (id: string) => void }) {
  const vramBadge = getVramBadge(m);
  const formatLabel = m.weights_format || (m.gguf_count > 0 ? "GGUF" : "Safetensors");

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onSelect(m.id)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect(m.id);
        }
      }}
      className="group relative flex flex-col justify-between p-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--accent-warm)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-warm)] transition-colors duration-150 cursor-pointer text-left"
    >
      <div>
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0 mt-0.5">
            <ModelBrandIcon modelId={m.id} author={m.author} tags={m.tags} size={22} />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)] mb-0.5">
              <span className="font-mono font-medium text-[var(--accent-warm)] truncate max-w-[130px]">{m.author}</span>
              <div className="flex items-center gap-1.5 font-mono text-[10px]">
                <span title="Downloads">{formatCount(m.downloads)} dl</span>
                <span>•</span>
                <span title="Likes">{m.likes} &hearts;</span>
              </div>
            </div>
            <h2
              className="text-sm font-medium text-[var(--text-primary)] group-hover:text-[var(--accent-warm)] transition-colors line-clamp-1"
              title={m.name}
            >
              {m.name}
            </h2>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 mt-3">
          {m.total_params_formatted && (
            <span className="px-2 py-0.5 rounded bg-[var(--bg-elevated)] text-[var(--text-primary)] border border-[var(--border-subtle)] text-[10px] font-mono">
              {m.total_params_formatted}
            </span>
          )}
          {m.architecture && (
            <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-700 border border-emerald-500/25 text-[10px] font-medium">
              {m.architecture}
            </span>
          )}
          <span className="px-2 py-0.5 rounded bg-[var(--bg-elevated)] text-[var(--accent-warm)] border border-[var(--border-subtle)] text-[10px] font-mono">
            {formatLabel}
          </span>
          {m.context_length && (
            <span className="px-2 py-0.5 rounded bg-[var(--bg-elevated)] text-[var(--text-muted)] border border-[var(--border-subtle)] text-[10px] font-mono">
              {(m.context_length / 1024).toFixed(0)}k ctx
            </span>
          )}
          <span className={`px-2 py-0.5 rounded border text-[10px] font-mono ${vramBadge.classes}`}>
            {vramBadge.label}
          </span>
        </div>
      </div>

      <div className="mt-4 pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between">
        <span className="text-[11px] text-[var(--text-muted)] font-mono">
          {m.pipeline_tag || formatLabel}
        </span>
        <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-strong)] group-hover:bg-[var(--accent-primary)] group-hover:border-[var(--accent-primary)] text-xs font-medium text-[var(--text-primary)] group-hover:text-[var(--accent-primary-fg)] transition-colors">
          <span>Download Weights</span>
          <ChevronDown className="w-3.5 h-3.5 -rotate-90 transition-transform" />
        </div>
      </div>
    </div>
  );
}

export function HubModelListRow({ model: m, onSelect }: { model: HubModelSearchItem; onSelect: (id: string) => void }) {
  const vramBadge = getVramBadge(m);
  const formatLabel = m.weights_format || (m.gguf_count > 0 ? "GGUF" : "Safetensors");

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onSelect(m.id)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect(m.id);
        }
      }}
      className="group flex items-center justify-between px-4 py-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--accent-warm)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-warm)] transition-colors cursor-pointer text-left"
    >
      <div className="flex items-center gap-3.5 min-w-0 flex-1 mr-4">
        <div className="w-8 h-8 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0">
          <ModelBrandIcon modelId={m.id} author={m.author} tags={m.tags} size={20} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h2 className="text-xs font-medium text-[var(--text-primary)] group-hover:text-[var(--accent-warm)] transition-colors truncate">
              {m.name}
            </h2>
            <span className="text-[10px] text-[var(--accent-warm)] font-mono shrink-0 hidden sm:inline">
              by {m.author}
            </span>
          </div>
          <span className="text-[10px] text-[var(--text-muted)] font-mono truncate block sm:hidden">{m.author}</span>
        </div>
      </div>

      <div className="hidden md:flex items-center gap-2 shrink-0 mr-6">
        {m.total_params_formatted && (
          <span className="px-2 py-0.5 rounded bg-[var(--bg-elevated)] text-[var(--text-primary)] border border-[var(--border-subtle)] text-[10px] font-mono">
            {m.total_params_formatted}
          </span>
        )}
        <span className="px-2 py-0.5 rounded bg-[var(--bg-elevated)] text-[var(--accent-warm)] border border-[var(--border-subtle)] text-[10px] font-mono">
          {formatLabel}
        </span>
        <span className={`px-2 py-0.5 rounded border text-[10px] font-mono ${vramBadge.classes}`}>
          {vramBadge.label}
        </span>
      </div>

      <div className="flex items-center gap-4 shrink-0 text-[var(--text-muted)] text-xs font-mono">
        <div className="hidden sm:flex items-center gap-2 text-[11px]">
          <span title="Downloads">{formatCount(m.downloads)} dl</span>
          <span>•</span>
          <span title="Likes">{m.likes} &hearts;</span>
        </div>
        <div className="w-7 h-7 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-strong)] group-hover:bg-[var(--accent-primary)] group-hover:border-[var(--accent-primary)] text-[var(--text-muted)] group-hover:text-[var(--accent-primary-fg)] flex items-center justify-center transition-colors">
          <ChevronRight className="w-4 h-4" />
        </div>
      </div>
    </div>
  );
}
