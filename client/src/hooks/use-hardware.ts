"use client";

import { useEffect, useState } from "react";

export interface GpuInfo {
  index: number;
  name: string;
  total_mb: number;
  used_mb: number;
  free_mb: number;
  total_gb: number;
  used_gb: number;
  free_gb: number;
}

export interface HardwareProfile {
  gpus: GpuInfo[];
  has_gpu: boolean;
  total_vram_gb: number;
  used_vram_gb: number;
  free_vram_gb: number;
  ram: { total_gb: number; used_gb: number; free_gb: number; percent: number };
  disk: { total_gb: number; used_gb: number; free_gb: number; percent: number };
  cpu: { cores: number; model: string; percent: number };
  timestamp: number;
}

export function useHardware() {
  const [hardware, setHardware] = useState<HardwareProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    let ws: WebSocket | null = null;

    fetch("/api/hardware")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data) setHardware(data);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });

    if (typeof window !== "undefined") {
      const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
      const wsUrl = `${proto}//${window.location.host}/ws/resources`;
      try {
        ws = new WebSocket(wsUrl);
        ws.onmessage = (ev) => {
          try {
            const data = JSON.parse(ev.data);
            if (active && data) setHardware(data);
          } catch {
            // ignore malformed frame
          }
        };
      } catch {
        // ignore ws connection errors
      }
    }

    return () => {
      active = false;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.close();
      }
    };
  }, []);

  return {
    hardware,
    loading,
    total_vram_gb: hardware?.total_vram_gb ?? 0,
  };
}
