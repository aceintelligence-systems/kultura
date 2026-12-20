"use client";

import { useState, useEffect, useRef, useTransition, useMemo } from "react";
import type {
  HubModelSearchItem,
  HubModelDetails,
  HubModelFile,
  DownloadStatusItem,
  DownloadRequestPayload,
} from "@/types/hub";
import {
  searchHubModels,
  fetchModelFiles,
  startModelDownload,
  cancelDownloadApi,
  subscribeToDownloadsStream,
} from "@/lib/api";

export type VramFitTier = "FITS" | "OFFLOAD" | "NO";

export function classifyModelTier(
  m: HubModelSearchItem,
  vramTotalGb: number,
  ramFreeGb: number
): VramFitTier {
  const est =
    m.estimated_vram_gb ??
    (m.param_size_b !== undefined && m.param_size_b !== null ? m.param_size_b * 0.75 : null);
  const budget = Math.max(vramTotalGb, ramFreeGb * 0.6);

  if (est === null) {
    return m.vram_tier === "fits" ? "FITS" : "OFFLOAD";
  }
  if (vramTotalGb > 0) {
    if (est <= vramTotalGb) return "FITS";
    if (est <= Math.max(vramTotalGb * 2, budget)) return "OFFLOAD";
    return "NO";
  }
  if (est <= budget) return "OFFLOAD";
  return "NO";
}

export function useModelHub(
  initialProvider: string,
  canDownload: boolean,
  onModelDownloaded?: () => void,
  vramLimitGb?: number | null,
  ramFreeGb?: number | null
) {
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [sort, setSort] = useState("downloads");
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [activeFilter, setActiveFilter] = useState("all");
  const [models, setModels] = useState<HubModelSearchItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [, startTransition] = useTransition();

  const [selectedRepoId, setSelectedRepoId] = useState<string | null>(null);
  const [modelDetails, setModelDetails] = useState<HubModelDetails | null>(null);
  const [loadingFiles, setLoadingFiles] = useState(false);

  const [downloads, setDownloads] = useState<DownloadStatusItem[]>([]);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [targetProviders, setTargetProviders] = useState<Record<string, DownloadRequestPayload["provider"]>>({});
  const completedIdsRef = useRef<Set<string>>(new Set());
  const isFirstDownloadsPayloadRef = useRef(true);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("kultura_hub_view_mode");
      if (saved === "grid" || saved === "list") setViewMode(saved);
    }
  }, []);

  const handleViewModeChange = (mode: "grid" | "list") => {
    setViewMode(mode);
    if (typeof window !== "undefined") localStorage.setItem("kultura_hub_view_mode", mode);
  };

  useEffect(() => {
    const handler = setTimeout(() => setDebouncedQuery(query), 350);
    return () => clearTimeout(handler);
  }, [query]);

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    searchHubModels(debouncedQuery.trim() || undefined, sort, 30, selectedCategory).then((results) => {
      if (active) {
        setModels(results);
        setIsLoading(false);
      }
    });
    return () => { active = false; };
  }, [debouncedQuery, sort, selectedCategory]);

  useEffect(() => {
    const unsubscribe = subscribeToDownloadsStream((items) => {
      setDownloads(items);
      if (isFirstDownloadsPayloadRef.current) {
        isFirstDownloadsPayloadRef.current = false;
        items.forEach((item) => {
          if (item.status === "completed") completedIdsRef.current.add(item.download_id);
        });
        return;
      }
      for (const item of items) {
        if (item.status === "completed" && !completedIdsRef.current.has(item.download_id)) {
          completedIdsRef.current.add(item.download_id);
          onModelDownloaded?.();
        }
      }
    });
    return () => unsubscribe();
  }, [onModelDownloaded]);

  useEffect(() => {
    if (!selectedRepoId) {
      setModelDetails(null);
      return;
    }
    let active = true;
    setLoadingFiles(true);
    fetchModelFiles(selectedRepoId).then((details) => {
      if (active) {
        setModelDetails(details);
        setLoadingFiles(false);
      }
    });
    return () => { active = false; };
  }, [selectedRepoId]);

  const filteredModels = useMemo(() => {
    return models.filter((m) => {
      if (activeFilter === "all") return true;
      const lowerName = m.name.toLowerCase();
      const tags = (m.tags || []).map((t) => t.toLowerCase());
      if (activeFilter === "fits_vram") {
        const tier = classifyModelTier(m, vramLimitGb ?? 0, ramFreeGb ?? 8);
        return tier === "FITS" || tier === "OFFLOAD";
      }
      if (activeFilter === "small") {
        if (m.param_size_b !== undefined && m.param_size_b !== null) return m.param_size_b <= 4.0;
        if (m.total_params_formatted) {
          const match = m.total_params_formatted.match(/^([\d.]+)\s*B/i);
          if (match && !isNaN(parseFloat(match[1]))) return parseFloat(match[1]) <= 4.0;
        }
        return /\b(0\.[1-9]|1|1\.[0-9]|2|2\.[0-9]|3|3\.[0-9]|4(\.0)?)b\b/i.test(lowerName);
      }
      if (activeFilter === "reasoning") {
        return lowerName.includes("r1") || lowerName.includes("reasoning") || lowerName.includes("thinking") ||
          tags.some((t) => t.includes("reasoning") || t.includes("thinking") || t.includes("r1"));
      }
      if (activeFilter === "coding") {
        return lowerName.includes("code") || lowerName.includes("coder") ||
          tags.some((t) => t.includes("code") || t.includes("coder"));
      }
      return true;
    });
  }, [models, activeFilter]);

  const defaultProvider = (initialProvider || "ollama") as DownloadRequestPayload["provider"];

  async function handleDownload(file: HubModelFile) {
    if (!selectedRepoId || !canDownload) return;
    setDownloadError(null);
    const provider = targetProviders[file.filename] || defaultProvider;
    try {
      await startModelDownload({ repo_id: selectedRepoId, filename: file.filename, quant: file.quant, provider });
    } catch (err: unknown) {
      setDownloadError(`Download failed: ${err instanceof Error ? err.message : "Unknown error"}`);
    }
  }

  async function handleCancelDownload(downloadId: string) {
    if (!canDownload) return;
    try {
      await cancelDownloadApi(downloadId);
    } catch (err) {
      console.warn("Cancel error:", err);
    }
  }

  return {
    query,
    setQuery,
    sort,
    setSort,
    selectedCategory,
    setSelectedCategory,
    activeFilter,
    selectFilter: (id: string) => startTransition(() => setActiveFilter(id)),
    models,
    filteredModels,
    isLoading,
    viewMode,
    handleViewModeChange,
    selectedRepoId,
    setSelectedRepoId,
    modelDetails,
    loadingFiles,
    downloads,
    downloadError,
    clearDownloadError: () => setDownloadError(null),
    activeDownloads: downloads.filter((d) => d.status === "downloading" || d.status === "pending"),
    failedDownloads: downloads.filter((d) => d.status === "failed"),
    targetProviders,
    setTargetProviders,
    defaultProvider,
    handleDownload,
    handleCancelDownload,
  };
}
