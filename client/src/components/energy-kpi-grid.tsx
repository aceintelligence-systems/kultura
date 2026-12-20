"use client";

import { Zap, DollarSign, Clock, Cpu, ShieldCheck } from "lucide-react";
import type { LedgerSummary, OverheadPool } from "@/lib/api";

interface EnergyKpiGridProps {
  summary: LedgerSummary | null;
  overhead: OverheadPool | null;
}

export function EnergyKpiGrid({ summary, overhead }: EnergyKpiGridProps) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
      <div className="p-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
        <span className="editorial-eyebrow flex items-center gap-1.5">
          <Zap className="w-3.5 h-3.5 text-[var(--accent-warm)]" /> Attributed Energy
        </span>
        <div className="text-2xl font-mono text-[var(--text-primary)] mt-2">
          {summary ? `${summary.total_energy_j.toLocaleString()} J` : "0 J"}
        </div>
        <p className="text-[11px] text-[var(--text-muted)] mt-1">
          Active inference energy (P - P_idle)
        </p>
      </div>

      <div className="p-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
        <span className="editorial-eyebrow flex items-center gap-1.5">
          <DollarSign className="w-3.5 h-3.5 text-emerald-500" /> Electricity Cost (Local GPU)
        </span>
        <div className="text-2xl font-mono text-emerald-500 mt-2">
          ${summary ? summary.total_cost.toFixed(6) : "0.000000"}
        </div>
        <p className="text-[11px] text-[var(--text-muted)] font-mono mt-1">
          Tariff: ${overhead?.tariff_per_kwh ?? 0.15}/kWh · no API fees
        </p>
      </div>

      <div className="p-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
        <span className="editorial-eyebrow flex items-center gap-1.5">
          <Clock className="w-3.5 h-3.5 text-[var(--text-secondary)]" /> Idle Overhead Pool
        </span>
        <div className="text-2xl font-mono text-[var(--text-primary)] mt-2">
          {overhead ? `${overhead.idle_energy_j.toLocaleString()} J` : "0 J"}
        </div>
        <p className="text-[11px] text-[var(--text-muted)] font-mono mt-1">
          P_idle: {overhead?.idle_power_w ?? 25.0} W · ${overhead ? overhead.idle_cost.toFixed(4) : "0.0000"} idle
        </p>
      </div>

      <div className="p-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
        <span className="editorial-eyebrow flex items-center gap-1.5">
          <Cpu className="w-3.5 h-3.5 text-[var(--accent-warm)]" /> Sensor Verification
        </span>
        <div className="mt-2.5">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono font-medium border ${
              overhead?.method === "measured"
                ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/30"
                : "bg-[var(--bg-elevated)] text-[var(--accent-warm)] border-[var(--border-strong)]"
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            {overhead?.method === "measured" ? "MEASURED (NVML)" : "ESTIMATED (TDP Model)"}
          </span>
        </div>
        <p className="text-[11px] text-[var(--text-muted)] font-mono mt-2">
          {summary?.measured_count ?? 0} measured · {summary?.estimated_count ?? 0} estimated
        </p>
      </div>
    </div>
  );
}
