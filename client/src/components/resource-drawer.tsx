"use client";

import React, { useEffect, useState } from "react";
import { X, Cpu, HardDrive, MemoryStick, AlertTriangle, CheckCircle2 } from "lucide-react";
import type { HardwareProfile } from "@/hooks/use-hardware";

interface SuggestedModel {
  id: string;
  backend: string;
  vram_required_gb: number;
  ram_required_gb: number;
  disk_required_gb: number;
  category: string;
  quant: string;
  description: string;
  instruct: boolean;
  fits: boolean;
  fits_gpu: boolean;
  exceeds_vram: boolean;
}

interface ResourceDrawerProps {
  open: boolean;
  hardware: HardwareProfile | null;
  onClose: () => void;
  onApplyVramFilter: (vramGb: number) => void;
}

export function ResourceDrawer({
  open,
  hardware,
  onClose,
  onApplyVramFilter,
}: ResourceDrawerProps) {
  const [suggestions, setSuggestions] = useState<SuggestedModel[]>([]);
  const [reason, setReason] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    fetch("/api/suggest")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data) {
          setSuggestions(data.suggestions || []);
          setReason(data.reason || null);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [open, hardware?.total_vram_gb]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const totalVram = hardware?.total_vram_gb ?? 0;
  const ram = hardware?.ram;
  const disk = hardware?.disk;
  const cpu = hardware?.cpu;

  return (
    <aside
      role="region"
      aria-label="Your Hardware and Model Suggestions"
      className="fixed top-0 right-0 z-40 h-full w-full max-w-[420px] bg-white border-l border-[#E6E4DF] shadow-xl flex flex-col transition-transform duration-200"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-4 border-b border-[#E6E4DF]">
        <div>
          <h2 className="text-sm font-semibold text-[#1C1C1C]">Your Hardware</h2>
          <p className="text-[11px] text-[#6B6B6B]">auto-refresh 2s</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close hardware drawer"
          className="p-1.5 rounded-lg text-[#6B6B6B] hover:text-[#1C1C1C] hover:bg-[#F5F4F0] cursor-pointer"
        >
          <X size={16} />
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
        {/* GPU Section */}
        <section className="space-y-2.5">
          <h3 className="text-[11px] font-mono uppercase tracking-wider text-[#6B6B6B]">GPU &amp; VRAM</h3>
          {hardware?.has_gpu && hardware.gpus.length > 0 ? (
            hardware.gpus.map((gpu) => {
              const pct = gpu.total_mb > 0 ? Math.min(100, Math.round((gpu.used_mb / gpu.total_mb) * 100)) : 0;
              return (
                <div
                  key={gpu.index}
                  className="p-3 rounded-xl border border-[#E6E4DF] bg-[#FAF9F6] space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#1C1C1C] truncate">{gpu.name}</span>
                    <span className="text-[11px] font-mono text-[#6B6B6B] shrink-0">
                      {gpu.used_gb.toFixed(1)} / {gpu.total_gb.toFixed(1)} GB
                    </span>
                  </div>
                  <div
                    role="progressbar"
                    aria-label={`${gpu.name} VRAM usage`}
                    aria-valuenow={pct}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    className="h-2 w-full rounded-full bg-[#E6E4DF] overflow-hidden"
                  >
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${pct}%`,
                        background: "linear-gradient(90deg, #10B981 0%, #F59E0B 60%, #EF4444 100%)",
                      }}
                    />
                  </div>
                  <p className="text-[11px] text-[#6B6B6B]">{gpu.free_gb.toFixed(2)} GB free</p>
                </div>
              );
            })
          ) : (
            <div className="p-3 rounded-xl border border-[#F59E0B]/40 bg-[#FBF3E4] flex items-start gap-2.5 text-xs text-[#1C1C1C]">
              <AlertTriangle size={15} className="text-[#C85A32] shrink-0 mt-0.5" />
              <span>No GPU detected — models run on CPU (slower)</span>
            </div>
          )}
        </section>

        {/* System Metrics */}
        <section className="grid grid-cols-3 gap-2.5">
          <div className="p-2.5 rounded-xl border border-[#E6E4DF] bg-[#FAF9F6]">
            <div className="flex items-center gap-1.5 text-[11px] text-[#6B6B6B]">
              <MemoryStick size={12} /> RAM
            </div>
            <p className="text-xs font-medium text-[#1C1C1C] mt-1">
              {ram ? `${ram.used_gb.toFixed(1)}/${ram.total_gb.toFixed(0)} GB` : "—"}
            </p>
          </div>
          <div className="p-2.5 rounded-xl border border-[#E6E4DF] bg-[#FAF9F6]">
            <div className="flex items-center gap-1.5 text-[11px] text-[#6B6B6B]">
              <HardDrive size={12} /> Disk Free
            </div>
            <p className="text-xs font-medium text-[#1C1C1C] mt-1">
              {disk ? `${disk.free_gb.toFixed(0)} GB` : "—"}
            </p>
          </div>
          <div className="p-2.5 rounded-xl border border-[#E6E4DF] bg-[#FAF9F6]">
            <div className="flex items-center gap-1.5 text-[11px] text-[#6B6B6B]">
              <Cpu size={12} /> CPU
            </div>
            <p className="text-xs font-medium text-[#1C1C1C] mt-1 truncate" title={cpu?.model}>
              {cpu ? `${cpu.cores} cores` : "—"}
            </p>
          </div>
        </section>

        {/* Recommendations */}
        <section className="space-y-2.5">
          <h3 className="text-[11px] font-mono uppercase tracking-wider text-[#6B6B6B]">
            Recommended for your setup
          </h3>
          {reason && <p className="text-xs text-[#6B6B6B]">{reason}</p>}
          <div className="space-y-2">
            {suggestions.slice(0, 8).map((m) => (
              <div
                key={m.id}
                className={`p-3 rounded-xl border text-xs space-y-1 ${
                  m.fits
                    ? "bg-[#ECFDF5]/60 border-[#10B981]/30"
                    : "bg-[#FEF2F2]/60 border-[#EF4444]/25 opacity-65"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-[#1C1C1C] truncate">{m.id}</span>
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium shrink-0 ${
                      m.fits ? "bg-[#10B981]/15 text-[#047857]" : "bg-[#EF4444]/15 text-[#B91C1C]"
                    }`}
                  >
                    {m.fits ? <CheckCircle2 size={10} /> : <AlertTriangle size={10} />}
                    {m.fits ? "Fits" : "Too big"}
                  </span>
                </div>
                <p className="text-[11px] text-[#6B6B6B] line-clamp-2">{m.description}</p>
                <div className="flex items-center gap-2 text-[10px] font-mono text-[#6B6B6B]">
                  <span>{m.vram_required_gb} GB VRAM</span>
                  <span>·</span>
                  <span>{m.category}</span>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Footer */}
      <div className="px-5 py-3.5 border-t border-[#E6E4DF] flex items-center justify-between gap-2 bg-[#FAF9F6]">
        <button
          type="button"
          onClick={() => {
            onApplyVramFilter(totalVram);
            onClose();
          }}
          className="flex-1 px-3 py-2 rounded-lg bg-[#1C1C1C] text-white text-xs font-medium hover:opacity-90 cursor-pointer"
        >
          {totalVram > 0
            ? `Show only models that fit my ${totalVram.toFixed(0)}GB VRAM`
            : "Show CPU-friendly models"}
        </button>
        <button
          type="button"
          onClick={onClose}
          className="px-3 py-2 rounded-lg border border-[#E6E4DF] bg-white text-xs text-[#1C1C1C] hover:bg-[#F5F4F0] cursor-pointer"
        >
          Close
        </button>
      </div>
    </aside>
  );
}
