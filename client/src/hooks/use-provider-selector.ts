"use client";

import { useEffect, useState, useRef } from "react";
import type { ProviderStatus, ModelInfo, VramStatus, LoadLifecycleProgress } from "@/types/provider";
import { fetchProviders, fetchProviderModels, fetchVramStatus, loadModelStream, unloadAllVram } from "@/lib/api";
import { useProviderHealth } from "./use-provider-health";

export function useProviderSelector({
  selectedProvider,
  selectedModel,
  onSelectProvider,
  onSelectModel,
  setIsModelReady,
  refreshKey,
  canLoadModels,
}: {
  selectedProvider: string;
  selectedModel: string;
  onSelectProvider: (provider: string) => void;
  onSelectModel: (model: string) => void;
  setIsModelReady: (ready: boolean) => void;
  refreshKey: number;
  canLoadModels: boolean;
}) {
  const [providers, setProviders] = useState<ProviderStatus[]>([]);
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [vram, setVram] = useState<VramStatus | null>(null);
  const [loadingStep, setLoadingStep] = useState<string | null>(null);
  const [loadingMsg, setLoadingMsg] = useState<string | null>(null);
  const [loadElapsed, setLoadElapsed] = useState(0);
  const [isEjecting, setIsEjecting] = useState(false);
  const [providerOpen, setProviderOpen] = useState(false);
  const [modelOpen, setModelOpen] = useState(false);

  const health = useProviderHealth(setProviders, setVram);
  const providerRef = useRef<HTMLDivElement>(null);
  const modelRef = useRef<HTMLDivElement>(null);
  const initialSyncedRef = useRef(false);

  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null;
    if (loadingStep && loadingStep !== "ready" && loadingStep !== "error") {
      setLoadElapsed(0);
      const start = Date.now();
      timer = setInterval(() => setLoadElapsed(Math.round((Date.now() - start) / 100) / 10), 100);
    } else {
      setLoadElapsed(0);
    }
    return () => { if (timer) clearInterval(timer); };
  }, [loadingStep]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (providerRef.current && !providerRef.current.contains(e.target as Node)) setProviderOpen(false);
      if (modelRef.current && !modelRef.current.contains(e.target as Node)) setModelOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    async function loadData() {
      const [provs, vr] = await Promise.all([fetchProviders(), fetchVramStatus()]);
      setProviders(provs);
      setVram(vr);
      if (!initialSyncedRef.current && vr?.active_provider && vr?.active_model && (vr?.used_mb ?? 0) > 0) {
        initialSyncedRef.current = true;
        onSelectProvider(vr.active_provider);
        onSelectModel(vr.active_model);
      }
    }
    loadData();
    const interval = setInterval(loadData, 3000);
    return () => clearInterval(interval);
  }, [onSelectProvider, onSelectModel]);

  useEffect(() => {
    const controller = new AbortController();
    fetchProviderModels(selectedProvider, controller.signal).then((mList) => {
      if (controller.signal.aborted) return;
      setModels(mList);
      if (mList.length > 0) {
        const activeM = mList.find((m) => m.is_active);
        onSelectModel(activeM ? activeM.name || activeM.id : mList[0].name || mList[0].id);
      } else {
        onSelectModel("");
      }
    });
    return () => controller.abort();
  }, [selectedProvider, refreshKey, onSelectModel]);

  useEffect(() => {
    setIsModelReady(Boolean(selectedModel && selectedModel.trim().length > 0));
  }, [selectedModel, setIsModelReady]);

  const isVramLoaded =
    vram?.active_provider === selectedProvider &&
    vram?.active_model === selectedModel &&
    (vram?.used_mb ?? 0) > 0;

  async function ejectIfNeeded() {
    if (!canLoadModels) return;
    setIsEjecting(true);
    try {
      await unloadAllVram();
      setVram(await fetchVramStatus());
    } catch (e) {
      console.warn("Auto-eject failed:", e);
    } finally {
      setIsEjecting(false);
    }
  }

  async function handleSwitchProvider(newProviderId: string) {
    setProviderOpen(false);
    if (newProviderId === selectedProvider) return;
    if (isVramLoaded || (vram?.used_mb ?? 0) > 50 || vram?.active_model) await ejectIfNeeded();
    onSelectProvider(newProviderId);
    onSelectModel("");
    setIsModelReady(false);
  }

  async function handleSwitchModel(newModelName: string) {
    setModelOpen(false);
    if (newModelName === selectedModel) return;
    if (isVramLoaded || (vram?.used_mb ?? 0) > 50) await ejectIfNeeded();
    onSelectModel(newModelName);
    setIsModelReady(false);
  }

  async function handleLoadModel() {
    if (!canLoadModels) return;
    setLoadingStep("stopping_previous");
    setLoadingMsg("Evicting previous models & allocating VRAM...");
    setIsModelReady(false);
    try {
      let isReady = false;
      await loadModelStream(selectedProvider, selectedModel, (progress: LoadLifecycleProgress) => {
        setLoadingStep(progress.step);
        setLoadingMsg(progress.message);
        if (progress.step === "ready") {
          isReady = true;
          setIsModelReady(true);
          setTimeout(() => { setLoadingStep(null); setLoadingMsg(null); }, 1500);
        } else if (progress.step === "error" || progress.step === "warning") {
          setTimeout(() => { setLoadingStep(null); setLoadingMsg(null); }, 4500);
        }
      });
      if (!isReady) setTimeout(() => { setLoadingStep(null); setLoadingMsg(null); }, 4500);
      setVram(await fetchVramStatus());
    } catch (err: unknown) {
      setLoadingStep("error");
      setLoadingMsg(err instanceof Error ? err.message : "Failed to load model");
      setTimeout(() => { setLoadingStep(null); setLoadingMsg(null); }, 4500);
    }
  }

  async function handleUnload() {
    if (!canLoadModels) return;
    setIsModelReady(false);
    await ejectIfNeeded();
  }

  return {
    providers, models, vram, loadingStep, loadingMsg, loadElapsed, isEjecting, isVramLoaded,
    providerOpen, setProviderOpen, modelOpen, setModelOpen, providerRef, modelRef,
    handleSwitchProvider, handleSwitchModel, handleLoadModel, handleUnload,
    ...health,
  };
}
