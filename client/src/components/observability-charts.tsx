"use client";

import type { ObservabilityOverview } from "@/types/observability";
import { SLO_LATENCY_SECONDS } from "@/lib/constants";
import { ObservabilityHealthCards } from "./observability-health-cards";

function TrafficChart({ overview }: { overview: ObservabilityOverview | null }) {
  const points = overview?.charts?.traffic || [];
  if (!points.length) {
    return <div className="text-[var(--text-muted)] text-xs py-12 text-center">No traffic data for this window</div>;
  }

  const maxReq = Math.max(...points.map((p) => p.requests), 5);
  const chartHeight = 140;

  return (
    <div className="w-full">
      <div className="h-36 flex items-end gap-1.5 pt-4 px-2 border-b border-[var(--border-subtle)]">
        {points.map((pt, i) => {
          const barHeight = Math.max((pt.requests / maxReq) * chartHeight, 6);
          return (
            <div key={i} className="flex-1 flex flex-col items-center group relative h-full justify-end">
              <div className="absolute -top-8 hidden group-hover:flex flex-col items-center bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-[10px] text-[var(--text-primary)] px-2 py-0.5 rounded pointer-events-none z-10 whitespace-nowrap font-mono">
                <span>
                  {pt.requests} reqs ({pt.rate} req/s)
                </span>
                <span className="text-[9px] text-[var(--text-muted)]">{pt.time}</span>
              </div>
              <div
                style={{ height: `${barHeight}px` }}
                className="w-full bg-[var(--accent-warm)]/80 group-hover:bg-[var(--accent-warm)] rounded-t-xs transition-colors cursor-pointer"
              />
            </div>
          );
        })}
      </div>
      <div className="flex justify-between text-[10px] font-mono text-[var(--text-muted)] px-2 pt-2">
        <span>{points[0]?.time}</span>
        <span>{points[Math.floor(points.length / 2)]?.time}</span>
        <span>{points[points.length - 1]?.time}</span>
      </div>
    </div>
  );
}

function LatencyChart({ overview }: { overview: ObservabilityOverview | null }) {
  const points = overview?.charts?.latency || [];
  if (!points.length) {
    return <div className="text-[var(--text-muted)] text-xs py-12 text-center">No latency data for this window</div>;
  }

  const maxLat = Math.max(...points.map((p) => Math.max(p.p95, p.slo * 1.25)), 4.0);
  const width = 500;
  const height = 140;
  const getY = (val: number) => height - (val / maxLat) * (height - 20) - 10;

  const p95Points = points
    .map((p, idx) => `${((idx / (points.length - 1)) * width).toFixed(1)},${getY(p.p95).toFixed(1)}`)
    .join(" ");
  const p50Points = points
    .map((p, idx) => `${((idx / (points.length - 1)) * width).toFixed(1)},${getY(p.p50).toFixed(1)}`)
    .join(" ");
  const sloY = getY(SLO_LATENCY_SECONDS);

  return (
    <div className="w-full">
      <div className="relative h-36 px-2">
        <svg className="w-full h-full overflow-visible" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
          <line x1="0" y1={sloY} x2={width} y2={sloY} stroke="#ef4444" strokeDasharray="4 4" strokeWidth="1.5" className="opacity-70" />
          <polyline fill="none" stroke="#d97706" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" points={p95Points} />
          <polyline fill="none" stroke="#10b981" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" points={p50Points} />
        </svg>
      </div>
      <div className="flex justify-between text-[10px] font-mono text-[var(--text-muted)] px-2 pt-2 border-t border-[var(--border-subtle)]">
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-0.5 bg-emerald-500 inline-block" /> p50
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-0.5 bg-amber-600 inline-block" /> p95
          </span>
          <span className="flex items-center gap-1 text-red-500">
            <span className="w-2.5 h-0.5 bg-red-500 inline-block" /> SLO target (3.0s)
          </span>
        </div>
        <span>Max scale: {maxLat.toFixed(1)}s</span>
      </div>
    </div>
  );
}

export function ObservabilityChartsAndHealth({
  overview,
  windowRange,
}: {
  overview: ObservabilityOverview | null;
  windowRange: string;
}) {
  const summary = overview?.summary;

  return (
    <>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="p-5 rounded-xl border bg-[var(--bg-surface)] border-[var(--border-subtle)]">
          <div className="flex items-center justify-between mb-2">
            <div>
              <h2 className="editorial-eyebrow">Request Traffic</h2>
              <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                Volume and request velocity over {windowRange}
              </p>
            </div>
            <span className="text-xs font-mono font-medium text-emerald-500">
              {summary?.requests ?? 0} total calls
            </span>
          </div>
          <TrafficChart overview={overview} />
        </div>

        <div className="p-5 rounded-xl border bg-[var(--bg-surface)] border-[var(--border-subtle)]">
          <div className="flex items-center justify-between mb-2">
            <div>
              <h2 className="editorial-eyebrow">End-to-end Latency (SLO: &lt; 3.0s)</h2>
              <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                p50 and p95 latency curve vs SLO threshold
              </p>
            </div>
            <span className="text-xs font-mono font-medium text-[var(--accent-warm)]">
              p95: {summary?.p95_latency_s ?? 0}s
            </span>
          </div>
          <LatencyChart overview={overview} />
        </div>
      </div>

      <ObservabilityHealthCards overview={overview} />
    </>
  );
}
