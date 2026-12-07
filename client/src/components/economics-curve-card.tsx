"use client";

import { Cpu } from "lucide-react";
import type { EconomicsData } from "@/lib/api";

interface EconomicsCurveCardProps {
  economics: EconomicsData;
  cloudPriceInput: string;
  onCloudPriceChange: (value: string) => void;
}

export function EconomicsCurveCard({
  economics,
  cloudPriceInput,
  onCloudPriceChange,
}: EconomicsCurveCardProps) {
  if (!economics.curve.length) return null;

  const W = 680;
  const H = 220;
  const PAD_L = 54;
  const PAD_R = 20;
  const PAD_T = 20;
  const PAD_B = 34;
  const plotW = W - PAD_L - PAD_R;
  const plotH = H - PAD_T - PAD_B;
  const maxCost = Math.max(
    economics.cloud_price_per_1m * 1.4,
    ...economics.curve.map((p) => p.local_cost_per_1m)
  );
  const xForPct = (pct: number) => PAD_L + (Math.min(100, Math.max(0, pct)) / 100) * plotW;
  const yForCost = (cost: number) =>
    PAD_T + plotH - (Math.min(maxCost, Math.max(0, cost)) / maxCost) * plotH;

  const polyPoints = economics.curve
    .map((p) => `${xForPct(p.utilization_pct).toFixed(1)},${yForCost(p.local_cost_per_1m).toFixed(1)}`)
    .join(" ");
  const cloudY = yForCost(economics.cloud_price_per_1m);
  const uStar = economics.break_even_utilization_pct;
  const curPct = Math.max(5, economics.current_utilization_pct);
  const curPoint =
    economics.curve.reduce((prev, curr) =>
      Math.abs(curr.utilization_pct - curPct) < Math.abs(prev.utilization_pct - curPct) ? curr : prev
    ) || economics.curve[0];
  const youX = xForPct(economics.current_utilization_pct);
  const youY = yForCost(
    economics.measured_cost_per_1m !== null ? economics.measured_cost_per_1m : curPoint.local_cost_per_1m
  );

  return (
    <div className="p-5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-medium text-[var(--text-primary)] flex items-center gap-2">
            <Cpu className="w-4 h-4 text-[var(--accent-warm)]" />
            Economics: Cost per 1M Tokens vs. Utilization %
          </h2>
          <p className="text-[11px] text-[var(--text-muted)] mt-0.5 font-mono">
            Local GPU (${economics.fixed_hourly_cost_usd.toFixed(4)}/hr fixed + active electricity) vs.{" "}
            <span className="text-[var(--text-primary)]">{economics.cloud_reference_model}</span>
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <label className="text-[var(--text-muted)]">Cloud $/1M:</label>
          <input
            type="number"
            step="0.25"
            min="0.1"
            value={cloudPriceInput}
            onChange={(e) => onCloudPriceChange(e.target.value)}
            className="w-20 px-2.5 py-1 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-strong)] text-[var(--text-primary)] font-mono text-xs focus:outline-none focus:border-[var(--accent-warm)]"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs font-mono">
        <div className="p-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
          <div className="text-[var(--text-muted)] text-[10px] tracking-wider">BREAK-EVEN u*</div>
          <div className="text-emerald-500 font-medium mt-1">
            {uStar !== null ? `${uStar}% util` : "Always cheaper"}
          </div>
        </div>
        <div className="p-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
          <div className="text-[var(--text-muted)] text-[10px] tracking-wider">YOUR UTILIZATION</div>
          <div className="text-[var(--accent-warm)] font-medium mt-1">
            {economics.current_utilization_pct}%
          </div>
        </div>
        <div className="p-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
          <div className="text-[var(--text-muted)] text-[10px] tracking-wider">MEASURED / 1M TOK</div>
          <div className="text-[var(--text-primary)] font-medium mt-1">
            {economics.measured_cost_per_1m !== null ? `$${economics.measured_cost_per_1m.toFixed(4)}` : "N/A"}
          </div>
        </div>
        <div className="p-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
          <div className="text-[var(--text-muted)] text-[10px] tracking-wider">ACTIVE SPEED</div>
          <div className="text-[var(--text-primary)] font-medium mt-1">
            {economics.measured_tokens_per_sec} tok/s
          </div>
        </div>
      </div>

      <div className="w-full overflow-x-auto">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full max-w-3xl h-auto font-mono">
          <line x1={PAD_L} y1={PAD_T} x2={PAD_L} y2={H - PAD_B} stroke="var(--border-strong)" strokeWidth="1" />
          <line x1={PAD_L} y1={H - PAD_B} x2={W - PAD_R} y2={H - PAD_B} stroke="var(--border-strong)" strokeWidth="1" />

          <text x={PAD_L - 6} y={PAD_T + 8} textAnchor="end" fill="var(--text-muted)" fontSize="10">
            ${maxCost.toFixed(2)}
          </text>
          <text x={PAD_L - 6} y={H - PAD_B} textAnchor="end" fill="var(--text-muted)" fontSize="10">
            $0.00
          </text>

          <line
            x1={PAD_L}
            y1={cloudY}
            x2={W - PAD_R}
            y2={cloudY}
            stroke="#d97706"
            strokeWidth="1.5"
            strokeDasharray="6 4"
          />
          <text x={W - PAD_R - 4} y={cloudY - 6} textAnchor="end" fill="#d97706" fontSize="10">
            Cloud (${economics.cloud_price_per_1m.toFixed(2)}/1M)
          </text>

          {uStar !== null && (
            <>
              <line
                x1={xForPct(uStar)}
                y1={PAD_T}
                x2={xForPct(uStar)}
                y2={H - PAD_B}
                stroke="#10b981"
                strokeWidth="1.2"
                strokeDasharray="4 3"
              />
              <text x={xForPct(uStar) + 4} y={H - PAD_B + 14} fill="#10b981" fontSize="10">
                u* {uStar}%
              </text>
            </>
          )}

          <polyline fill="none" stroke="var(--text-primary)" strokeWidth="2.2" points={polyPoints} />

          <circle cx={youX} cy={youY} r="5" fill="var(--accent-warm)" stroke="var(--bg-surface)" strokeWidth="1.5" />
          <text x={Math.min(W - 95, youX + 8)} y={Math.max(PAD_T + 12, youY - 6)} fill="var(--accent-warm)" fontSize="10">
            ● you are here ({economics.current_utilization_pct}%)
          </text>

          <text x={PAD_L} y={H - 8} fill="var(--text-muted)" fontSize="10">0%</text>
          <text x={xForPct(50)} y={H - 8} textAnchor="middle" fill="var(--text-muted)" fontSize="10">
            50% utilization
          </text>
          <text x={W - PAD_R} y={H - 8} textAnchor="end" fill="var(--text-muted)" fontSize="10">100%</text>
        </svg>
      </div>
    </div>
  );
}
