"use client";

import React, { useState, useEffect, useCallback } from "react";
import { ArrowLeft, RefreshCw, AlertCircle } from "lucide-react";
import {
  fetchLedgerApi,
  fetchOverheadApi,
  fetchModelCostPer1mApi,
  fetchEconomicsApi,
  ForbiddenError,
  type LedgerItem,
  type LedgerSummary,
  type OverheadPool,
  type ModelCostStat,
  type EconomicsData,
} from "@/lib/api";
import { useAuthorization } from "@/context/authorization-context";
import { EnergyKpiGrid } from "./energy-kpi-grid";
import { EconomicsCurveCard } from "./economics-curve-card";
import { EnergyLedgerTables } from "./energy-ledger-tables";

export function EnergyCostView({ onClose }: { onClose: () => void }) {
  const { can } = useAuthorization();
  const canViewEconomics = can("observability:view");
  const [ledgerItems, setLedgerItems] = useState<LedgerItem[]>([]);
  const [overhead, setOverhead] = useState<OverheadPool | null>(null);
  const [modelStats, setModelStats] = useState<ModelCostStat[]>([]);
  const [economics, setEconomics] = useState<EconomicsData | null>(null);
  const [cloudPriceInput, setCloudPriceInput] = useState<string>("5.00");
  const [summary, setSummary] = useState<LedgerSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modelFilter, setModelFilter] = useState("");
  const [providerFilter, setProviderFilter] = useState("");

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const parsedCloud = parseFloat(cloudPriceInput);
      const validCloudPrice = !Number.isNaN(parsedCloud) && parsedCloud > 0 ? parsedCloud : undefined;

      const [ledgerData, overheadData, modelsData, econData] = await Promise.all([
        fetchLedgerApi({ model: modelFilter || undefined, provider: providerFilter || undefined }),
        fetchOverheadApi(),
        fetchModelCostPer1mApi(),
        canViewEconomics
          ? fetchEconomicsApi(validCloudPrice).catch((err) => {
              if (err instanceof ForbiddenError) return null;
              throw err;
            })
          : Promise.resolve(null),
      ]);

      setLedgerItems(ledgerData.items || []);
      setSummary(ledgerData.summary || null);
      setOverhead(overheadData);
      setModelStats(modelsData);
      setEconomics(econData);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed loading energy ledger");
    } finally {
      setLoading(false);
    }
  }, [modelFilter, providerFilter, cloudPriceInput, canViewEconomics]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  return (
    <div className="flex-1 flex flex-col h-full bg-[var(--bg-canvas)] text-[var(--text-primary)] overflow-y-auto">
      <div className="px-8 py-5 border-b border-[var(--border-subtle)] flex items-center justify-between sticky top-0 bg-[var(--bg-canvas)] z-10">
        <div className="flex items-center gap-3.5">
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
            title="Back to Chat"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <p className="editorial-eyebrow mb-1">Telemetry &amp; Accounting</p>
            <h1 className="editorial-display text-2xl sm:text-3xl">Energy &amp; GPU Cost Ledger</h1>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              High-frequency NVML (~10 Hz) power sampling, trapezoidal integration &amp; local electricity accounting (no API fees)
            </p>
          </div>
        </div>

        <button
          onClick={fetchData}
          disabled={loading}
          className="flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] text-xs font-medium text-[var(--text-primary)] transition-colors border border-[var(--border-strong)] cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
        </button>
      </div>

      <div className="px-8 py-6 space-y-6 max-w-7xl w-full mx-auto">
        {error && (
          <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/25 text-xs text-red-500 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <EnergyKpiGrid summary={summary} overhead={overhead} />

        {economics && (
          <EconomicsCurveCard
            economics={economics}
            cloudPriceInput={cloudPriceInput}
            onCloudPriceChange={setCloudPriceInput}
          />
        )}

        <EnergyLedgerTables
          modelStats={modelStats}
          ledgerItems={ledgerItems}
          modelFilter={modelFilter}
          onModelFilterChange={setModelFilter}
          providerFilter={providerFilter}
          onProviderFilterChange={setProviderFilter}
        />
      </div>
    </div>
  );
}
