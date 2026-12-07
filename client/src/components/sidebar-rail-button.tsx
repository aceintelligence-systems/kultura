"use client";

import { useState } from "react";

export function IcoPlus() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
      <line x1="12" y1="5" x2="12" y2="19" />
      <line x1="5" y1="12" x2="19" y2="12" />
    </svg>
  );
}

export function IcoClock() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
      <circle cx="12" cy="12" r="9" />
      <polyline points="12 7 12 12 15.5 15.5" />
    </svg>
  );
}

export function RailBtn({
  children,
  onClick,
  label,
  active = false,
  badge,
}: {
  children: React.ReactNode;
  onClick: () => void;
  label: string;
  active?: boolean;
  badge?: number;
}) {
  const [tip, setTip] = useState(false);

  return (
    <div className="relative">
      <button
        onClick={onClick}
        aria-label={label}
        onMouseEnter={() => setTip(true)}
        onMouseLeave={() => setTip(false)}
        className="relative flex items-center justify-center rounded-lg border transition-colors duration-150 cursor-pointer"
        style={{
          width: 38,
          height: 38,
          color: active ? "var(--text-primary)" : "var(--text-muted)",
          backgroundColor: active ? "var(--bg-elevated)" : "transparent",
          borderColor: active ? "var(--border-subtle)" : "transparent",
        }}
      >
        {children}
        {badge !== undefined && badge > 0 && (
          <span
            className="absolute -top-1 -right-1 text-[10px] font-mono font-medium text-white rounded-full w-4 h-4 flex items-center justify-center"
            style={{ backgroundColor: "var(--accent-warm)" }}
          >
            {badge}
          </span>
        )}
      </button>
      {tip && (
        <div
          className="absolute top-1/2 -translate-y-1/2 z-50 px-2.5 py-1 rounded-md text-xs whitespace-nowrap pointer-events-none border"
          style={{
            left: 46,
            backgroundColor: "var(--bg-surface)",
            color: "var(--text-primary)",
            borderColor: "var(--border-strong)",
          }}
        >
          {label}
        </div>
      )}
    </div>
  );
}
