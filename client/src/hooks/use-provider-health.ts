"use client";

import { useCallback, useRef, useState } from "react";
import type {
  ProviderStatus,
  VramStatus,
  ComprehensiveHealthStatus,
  ModelHealthReport,
} from "@/types/provider";
import { fetchProviders, fetchVramStatus, fetchProvidersHealth, fetchModelHealth } from "@/lib/api";

export function useProviderHealth(
  setProviders: (p: ProviderStatus[]) => void,
  setVram: (v: VramStatus | null) => void,
  selectedProvider?: string,
  selectedModel?: string
) {
  const [healthModalOpen, setHealthModalOpen] = useState(false);
  const [healthData, setHealthData] = useState<ComprehensiveHealthStatus | null>(null);
  const [modelHealth, setModelHealth] = useState<ModelHealthReport | null>(null);
  const [isCheckingHealth, setIsCheckingHealth] = useState(false);
  const [isCheckingModelHealth, setIsCheckingModelHealth] = useState(false);
  const modelCheckSeqRef = useRef(0);

  const checkModelHealth = useCallback(
    async (runSmoke = true): Promise<ModelHealthReport | null> => {
      if (!selectedProvider) return null;
      const seq = ++modelCheckSeqRef.current;
      setIsCheckingModelHealth(true);
      try {
        const report = await fetchModelHealth(selectedProvider, selectedModel || undefined, {
          runSmoke,
        });
        if (report && seq === modelCheckSeqRef.current) {
          setModelHealth(report);
        }
        return report;
      } finally {
        if (seq === modelCheckSeqRef.current) {
          setIsCheckingModelHealth(false);
        }
      }
    },
    [selectedProvider, selectedModel]
  );

  async function handleOpenHealthModal() {
    setHealthModalOpen(true);
    setIsCheckingHealth(true);
    void checkModelHealth(true);
    try {
      setHealthData(await fetchProvidersHealth());
    } finally {
      setIsCheckingHealth(false);
    }
  }

  async function handleRefreshHealth() {
    setIsCheckingHealth(true);
    try {
      const [data, provs, vr] = await Promise.all([
        fetchProvidersHealth(),
        fetchProviders(),
        fetchVramStatus(),
        checkModelHealth(true),
      ]);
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
    modelHealth,
    isCheckingHealth,
    isCheckingModelHealth,
    checkModelHealth,
    handleOpenHealthModal,
    handleRefreshHealth,
  };
}
