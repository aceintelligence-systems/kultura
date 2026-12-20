"use client";

import { DollarSign, Filter } from "lucide-react";
import type { LedgerItem, ModelCostStat } from "@/lib/api";

interface EnergyLedgerTablesProps {
  modelStats: ModelCostStat[];
  ledgerItems: LedgerItem[];
  modelFilter: string;
  onModelFilterChange: (v: string) => void;
  providerFilter: string;
  onProviderFilterChange: (v: string) => void;
}

export function EnergyLedgerTables({
  modelStats,
  ledgerItems,
  modelFilter,
  onModelFilterChange,
  providerFilter,
  onProviderFilterChange,
}: EnergyLedgerTablesProps) {
  return (
    <>
      {modelStats.length > 0 && (
        <div className="p-5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
          <h2 className="text-sm font-medium text-[var(--text-primary)] mb-1 flex items-center gap-2">
            <DollarSign className="w-4 h-4 text-emerald-500" /> Electricity Cost per 1M Tokens per Model
          </h2>
          <p className="text-[11px] text-[var(--text-muted)] mb-3">
            Local hardware energy estimate — no per-token API fees are incurred.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs font-mono">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                  <th className="pb-2.5 font-medium">Model</th>
                  <th className="pb-2.5 font-medium">Provider</th>
                  <th className="pb-2.5 font-medium text-right">Requests</th>
                  <th className="pb-2.5 font-medium text-right">Tokens</th>
                  <th className="pb-2.5 font-medium text-right">Energy (J)</th>
                  <th className="pb-2.5 font-medium text-right">Electricity ($)</th>
                  <th className="pb-2.5 font-medium text-right">Electricity / 1M Tokens</th>
                  <th className="pb-2.5 font-medium text-right">Joules / Token</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {modelStats.map((ms) => (
                  <tr key={`${ms.provider}-${ms.model}`} className="hover:bg-[var(--bg-elevated)]/40">
                    <td className="py-2.5 font-medium text-[var(--text-primary)]">{ms.model}</td>
                    <td className="py-2.5 text-[var(--text-muted)]">{ms.provider}</td>
                    <td className="py-2.5 text-right text-[var(--text-secondary)]">{ms.request_count}</td>
                    <td className="py-2.5 text-right text-[var(--text-secondary)]">{ms.total_tokens.toLocaleString()}</td>
                    <td className="py-2.5 text-right text-[var(--accent-warm)] font-medium">{ms.total_energy_j.toLocaleString()} J</td>
                    <td className="py-2.5 text-right text-emerald-500">${ms.total_cost.toFixed(6)}</td>
                    <td className="py-2.5 text-right text-[var(--text-primary)] font-medium">${ms.cost_per_1m_tokens.toFixed(4)}</td>
                    <td className="py-2.5 text-right text-[var(--text-muted)]">{ms.joules_per_token.toFixed(3)} J/tok</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="p-5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
          <h2 className="text-sm font-medium text-[var(--text-primary)] flex items-center gap-2">
            <Filter className="w-4 h-4 text-[var(--text-muted)]" /> Historical Request Ledger
          </h2>
          <div className="flex items-center gap-2">
            <input
              type="text"
              placeholder="Filter by model..."
              value={modelFilter}
              onChange={(e) => onModelFilterChange(e.target.value)}
              className="px-3 py-1 text-xs rounded-full bg-[var(--bg-canvas)] border border-[var(--border-strong)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-warm)]"
            />
            <input
              type="text"
              placeholder="Filter by provider..."
              value={providerFilter}
              onChange={(e) => onProviderFilterChange(e.target.value)}
              className="px-3 py-1 text-xs rounded-full bg-[var(--bg-canvas)] border border-[var(--border-strong)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-warm)]"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs font-mono">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                <th className="pb-2.5 font-medium">Request ID</th>
                <th className="pb-2.5 font-medium">Model</th>
                <th className="pb-2.5 font-medium">Provider</th>
                <th className="pb-2.5 font-medium text-right">Tokens</th>
                <th className="pb-2.5 font-medium text-right">Duration</th>
                <th className="pb-2.5 font-medium text-right">Energy</th>
                <th className="pb-2.5 font-medium text-right">Electricity</th>
                <th className="pb-2.5 font-medium text-center">Method</th>
                <th className="pb-2.5 font-medium text-right">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {ledgerItems.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-[var(--text-muted)]">
                    No ledger entries recorded yet. Complete a chat inference to generate records.
                  </td>
                </tr>
              ) : (
                ledgerItems.map((item) => (
                  <tr key={item.id} className="hover:bg-[var(--bg-elevated)]/40">
                    <td className="py-2.5 text-[var(--text-muted)]">{item.request_id}</td>
                    <td className="py-2.5 font-medium text-[var(--text-primary)]">{item.model}</td>
                    <td className="py-2.5 text-[var(--text-muted)]">{item.provider}</td>
                    <td className="py-2.5 text-right text-[var(--text-secondary)]">{item.total_tokens}</td>
                    <td className="py-2.5 text-right text-[var(--text-muted)]">{(item.duration_ms / 1000).toFixed(2)}s</td>
                    <td className="py-2.5 text-right text-[var(--accent-warm)] font-medium">{item.energy_j.toFixed(2)} J</td>
                    <td className="py-2.5 text-right text-emerald-500">
                      ${item.cost < 0.0001 ? item.cost.toFixed(6) : item.cost.toFixed(4)}
                    </td>
                    <td className="py-2.5 text-center">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9px] font-medium border ${
                          item.method === "measured"
                            ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/30"
                            : "bg-[var(--bg-elevated)] text-[var(--accent-warm)] border-[var(--border-strong)]"
                        }`}
                      >
                        {item.method.toUpperCase()}
                      </span>
                    </td>
                    <td className="py-2.5 text-right text-[var(--text-muted)]">
                      {item.created_at ? new Date(item.created_at).toLocaleTimeString() : "-"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
