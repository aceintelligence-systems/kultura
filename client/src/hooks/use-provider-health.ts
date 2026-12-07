"use client";

import { useState } from "react";
import type { ProviderStatus, VramStatus, ComprehensiveHealthStatus } from "@/types/provider";
import { fetchProviders, fetchVramStatus, fetchProvidersHealth } from "@/lib/api";

export function useProviderHealth(
  setProviders: (p: ProviderStatus[]) => void,
  setVram: (v: VramStatus | null) => void
) {
  const [healthModalOpen, setHealthModalOpen] = useState(false);
  const [healthData, setHealthData] = useState<ComprehensiveHealthStatus | null>(null);
  const [isCheckingHealth, setIsCheckingHealth] = useState(false);

  async function handleOpenHealthModal() {
    setHealthModalOpen(true);
    setIsCheckingHealth(true);
    try {
      setHealthData(await fetchProvidersHealth());
    } finally {
      setIsCheckingHealth(false);
    }
  }

  async function handleRefreshHealth() {
    setIsCheckingHealth(true);
    try {
      const [data, provs, vr] = await Promise.all([fetchProvidersHealth(), fetchProviders(), fetchVramStatus()]);
      setHealthData(data);
      setProviders(provs);
      setVram(vr);
    } finally {
      setIsCheckingHealth(false);
    }
  }

  return {
    healthModalOpen,
    setHealthModalOpen,
    healthData,
    isCheckingHealth,
    handleOpenHealthModal,
    handleRefreshHealth,
  };
}
