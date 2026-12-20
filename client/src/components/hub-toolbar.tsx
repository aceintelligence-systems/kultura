"use client";

import { Search, X, ArrowUpDown, LayoutGrid, List } from "lucide-react";
import { HUB_CATEGORIES } from "@/lib/constants";
import { FILTER_CHIPS, SORT_OPTIONS } from "./hub-constants";

interface HubToolbarProps {
  query: string;
  onChangeQuery: (q: string) => void;
  filteredCount: number;
  activeFilter: string;
  onSelectFilter: (id: string) => void;
  sort: string;
  onChangeSort: (s: string) => void;
  viewMode: "grid" | "list";
  onChangeViewMode: (m: "grid" | "list") => void;
  selectedCategory: string;
  onSelectCategory: (c: string) => void;
  totalVramGb?: number;
  hwLoading?: boolean;
}

export function HubToolbar({
  query,
  onChangeQuery,
  filteredCount,
  activeFilter,
  onSelectFilter,
  sort,
  onChangeSort,
  viewMode,
  onChangeViewMode,
  selectedCategory,
  onSelectCategory,
  totalVramGb = 0,
  hwLoading = false,
}: HubToolbarProps) {
  return (
    <div className="px-6 py-3.5 border-b border-[var(--border-subtle)] bg-[var(--bg-shell)] flex flex-col gap-3 flex-shrink-0">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1 max-w-2xl">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="text"
              value={query}
              onChange={(e) => onChangeQuery(e.target.value)}
              placeholder="Search LLMs, Vision, Video (Wan2.1, LTX), Audio or repo ID..."
              className="w-full pl-9 pr-8 py-2 rounded-full bg-[var(--bg-surface)] border border-[var(--border-strong)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-warm)] transition-colors"
            />
            {query && (
              <button
                onClick={() => onChangeQuery("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                title="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <span className="text-[11px] text-[var(--text-muted)] font-mono shrink-0">
            Showing {filteredCount} model{filteredCount === 1 ? "" : "s"}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 bg-[var(--bg-surface)] p-1 rounded-full border border-[var(--border-subtle)]">
            {FILTER_CHIPS.map((chip) => {
              const Icon = chip.icon;
              const isActive = activeFilter === chip.id;
              return (
                <button
                  key={chip.id}
                  onClick={() => onSelectFilter(chip.id)}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors cursor-pointer ${
                    isActive
                      ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                      : "text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                  }`}
                >
                  {Icon && <Icon className="w-3 h-3" />}
                  <span>
                    {chip.id === "fits_vram"
                      ? hwLoading
                        ? "Detecting…"
                        : totalVramGb > 0
                          ? `Fits my VRAM (${totalVramGb.toFixed(0)}GB)`
                          : "Fits my VRAM (CPU)"
                      : chip.label}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="relative">
            <select
              value={sort}
              onChange={(e) => onChangeSort(e.target.value)}
              className="appearance-none bg-[var(--bg-surface)] border border-[var(--border-strong)] text-xs text-[var(--text-primary)] font-medium py-1.5 pl-3.5 pr-8 rounded-full focus:outline-none focus:border-[var(--accent-warm)] cursor-pointer"
            >
              {SORT_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id} className="bg-[var(--bg-surface)] text-[var(--text-primary)]">
                  {opt.label}
                </option>
              ))}
            </select>
            <ArrowUpDown className="w-3 h-3 text-[var(--text-muted)] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>

          <div className="flex items-center bg-[var(--bg-surface)] p-1 rounded-full border border-[var(--border-subtle)]">
            <button
              onClick={() => onChangeViewMode("grid")}
              className={`p-1.5 rounded-full transition-colors cursor-pointer ${
                viewMode === "grid"
                  ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
              title="Grid View"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => onChangeViewMode("list")}
              className={`p-1.5 rounded-full transition-colors cursor-pointer ${
                viewMode === "list"
                  ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
              title="List View"
            >
              <List className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {query.includes("/") && (
        <div className="px-3.5 py-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--accent-warm)] text-[var(--text-primary)] text-xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-[var(--accent-warm)]" />
            <span>
              <strong>Direct HuggingFace Lookup:</strong> Searching exact repository{" "}
              <code className="font-mono text-[var(--accent-warm)] bg-[var(--bg-elevated)] px-1.5 py-0.5 rounded">
                {query.trim()}
              </code>{" "}
              directly on HuggingFace API.
            </span>
          </div>
          <span className="editorial-eyebrow text-[var(--accent-warm)]">Custom Model Support</span>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
        <span className="text-[11px] text-[var(--text-muted)] font-mono mr-1">Categories:</span>
        {HUB_CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            onClick={() => onSelectCategory(cat.id)}
            className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
              selectedCategory === cat.id
                ? "bg-[var(--bg-elevated)] text-[var(--accent-warm)] border-[var(--accent-warm)]"
                : "bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-primary)] border-[var(--border-subtle)]"
            }`}
          >
            {cat.label}
          </button>
        ))}
      </div>
    </div>
  );
}
