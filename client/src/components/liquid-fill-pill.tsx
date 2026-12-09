"use client";

import React from "react";
import { Power } from "lucide-react";

interface LiquidFillPillProps {
  progress: number;
  status: "offline" | "starting" | "stopping" | "online" | "error";
  label?: string | null;
  compact?: boolean;
  onClick?: (e: React.MouseEvent) => void;
  disabled?: boolean;
  title?: string;
}

export function LiquidFillPill({
  progress,
  status,
  label,
  compact = false,
  onClick,
  disabled = false,
  title,
}: LiquidFillPillProps) {
  const clamped = Math.max(0, Math.min(100, status === "online" ? 100 : status === "stopping" ? 0 : progress));
  const isStarting = status === "starting";
  const isOnline = status === "online";
  const isError = status === "error";

  const displayLabel =
    label ||
    (isOnline
      ? "ON"
      : isStarting
        ? `${clamped}%`
        : status === "stopping"
          ? "..."
          : isError
            ? "ERR"
            : "OFF");

  const fillColor = isOnline
    ? "rgba(16, 185, 129, 0.24)"
    : isStarting
      ? "rgba(200, 90, 50, 0.30)"
      : "transparent";

  const sharedClass = `relative inline-flex items-center justify-center gap-1 overflow-hidden rounded-full border font-mono select-none transition-colors ${
    compact ? "px-2.5 py-0.5 text-[10px] min-w-[54px]" : "px-3 py-0.5 text-[10px] min-w-[66px]"
  } ${
    isError
      ? "border-red-300 bg-red-50 text-red-600"
      : isOnline
        ? "border-emerald-500/40 bg-neutral-100 text-emerald-700 hover:border-red-300 hover:text-red-700"
        : isStarting
          ? "border-amber-400/60 bg-neutral-100 text-[#1C1C1C]"
          : "border-neutral-300 bg-neutral-100 text-neutral-600 hover:border-[#1C1C1C]"
  } ${onClick ? (disabled ? "opacity-45 cursor-not-allowed" : "cursor-pointer") : ""}`;

  const inner = (
    <>
      <span
        aria-hidden="true"
        className="absolute bottom-0 left-0 right-0 transition-all duration-500 ease-out pointer-events-none"
        style={{ height: `${clamped}%`, backgroundColor: fillColor }}
      >
        {isStarting && clamped > 0 && clamped < 100 && (
          <svg
            className="absolute -top-1.5 left-0 w-[200%] h-2 animate-pulse opacity-85"
            viewBox="0 0 120 12"
            preserveAspectRatio="none"
          >
            <path d="M0 6 Q 15 0, 30 6 T 60 6 T 90 6 T 120 6 L 120 12 L 0 12 Z" fill="rgba(200, 90, 50, 0.45)" />
          </svg>
        )}
      </span>
      <span className="relative z-10 inline-flex items-center gap-1 font-medium tracking-tight whitespace-nowrap">
        {onClick && <Power size={9} className="shrink-0" />}
        <span>{displayLabel}</span>
      </span>
    </>
  );

  if (onClick) {
    return (
      <button type="button" onClick={onClick} disabled={disabled} title={title} className={sharedClass}>
        {inner}
      </button>
    );
  }
  return <span className={sharedClass}>{inner}</span>;
}
