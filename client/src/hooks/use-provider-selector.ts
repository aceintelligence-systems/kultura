"use client";

import { useEffect, useState, useRef, useCallback } from "react";
import type { ProviderStatus, ModelInfo, VramStatus, LoadLifecycleProgress } from "@/types/provider";
import { fetchProviders, fetchProviderModels, fetchVramStatus, loadModelStream, unloadAllVram } from "@/lib/api";
import { useInferenceSelection } from "@/context/inference-context";
import { useProviderHealth } from "./use-provider-health";
import { useProviderLifecycle } from "./use-provider-lifecycle";

export function useProviderSelector({
  selectedProvider,
  selectedModel,
  onSelectProvider,
  onSelectModel,
  setIsModelReady,
  refreshKey,
  canLoadModels,
  canManageProviders = false,
  onModelsChange,
  enabled = true,
}: {
  selectedProvider: string;
  selectedModel: string;
  onSelectProvider: (provider: string) => void;
  onSelectModel: (model: string) => void;
  setIsModelReady: (ready: boolean) => void;
  refreshKey: number;
  canLoadModels: boolean;
  canManageProviders?: boolean;
  onModelsChange?: (models: ModelInfo[]) => void;
  enabled?: boolean;
}) {
  const [providers, setProviders] = useState<ProviderStatus[]>([]);
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [vram, setVram] = useState<VramStatus | null>(null);
  const [loadingStep, setLoadingStep] = useState<string | null>(null);
  const [loadingMsg, setLoadingMsg] = useState<string | null>(null);
  const [loadElapsed, setLoadElapsed] = useState(0);
  const [lruNotice, setLruNotice] = useState<string | null>(null);
  const [isEjecting, setIsEjecting] = useState(false);
  const [providerOpen, setProviderOpen] = useState(false);
  const [modelOpen, setModelOpen] = useState(false);

  const { setIsProviderOnline, setIsVramModelLoaded, registerEnsureReadyAction } =
    useInferenceSelection();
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

  // Poll /api/providers & /api/vram ONLY while Chat route is active (Task 2)
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    async function loadData() {
      const [provs, vr] = await Promise.all([fetchProviders(), fetchVramStatus()]);
      if (!active) return;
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
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [enabled, onSelectProvider, onSelectModel]);

  // Fetch models list cleanly without modifying/evicting any resident VRAM models
  useEffect(() => {
    const controller = new AbortController();
    fetchProviderModels(selectedProvider, controller.signal).then((mList) => {
      if (controller.signal.aborted) return;
      setModels(mList);
      onModelsChange?.(mList);
      if (mList.length > 0) {
        const stillExists = mList.some((m) => (m.name || m.id) === selectedModel);
        if (!stillExists) {
          const activeM = mList.find((m) => m.is_active);
          onSelectModel(activeM ? activeM.name || activeM.id : mList[0].name || mList[0].id);
        }
      } else {
        onSelectModel("");
      }
    });
    return () => controller.abort();
  }, [selectedProvider, refreshKey, selectedModel, onSelectModel, onModelsChange]);

  useEffect(() => {
    setIsModelReady(Boolean(selectedModel && selectedModel.trim().length > 0));
  }, [selectedModel, setIsModelReady]);

  const loadedSet = vram?.loaded_models || [];
  const isVramLoaded = Boolean(
    selectedModel &&
      (loadedSet.some((m) => m.provider === selectedProvider && m.model === selectedModel) ||
        models.some((m) => (m.name === selectedModel || m.id === selectedModel) && m.is_active) ||
        (vram?.active_provider === selectedProvider && vram?.active_model === selectedModel && (vram?.used_mb ?? 0) > 0))
  );

  const refreshAllState = useCallback(async () => {
    const [provs, vr, mList] = await Promise.all([
      fetchProviders(),
      fetchVramStatus(),
      fetchProviderModels(selectedProvider),
    ]);
    setProviders(provs);
    setVram(vr);
    setModels(mList);
    onModelsChange?.(mList);
  }, [selectedProvider, onModelsChange]);

  const lifecycle = useProviderLifecycle({
    providers,
    canManageProviders,
    canLoadModels,
    onLifecycleSettled: refreshAllState,
    enabled,
  });

  const selectedProviderObj = providers.find((p) => p.name === selectedProvider);
  const selectedLiveState =
    lifecycle.eventsByProvider[selectedProvider]?.lifecycle_state ||
    selectedProviderObj?.lifecycle_state ||
    (selectedProviderObj?.status === "running" ? "online" : "offline");
  const isProviderOnline = providers.length === 0 ? true : selectedLiveState === "online";

  useEffect(() => {
    setIsProviderOnline(isProviderOnline);
    setIsVramModelLoaded(
      isVramLoaded || loadedSet.some((m) => m.provider === selectedProvider)
    );
  }, [isProviderOnline, isVramLoaded, loadedSet, selectedProvider, setIsProviderOnline, setIsVramModelLoaded]);

  // Never evict VRAM during provider selection; preserve all concurrent providers cleanly
  function handleSwitchProvider(newProviderId: string) {
    setProviderOpen(false);
    if (newProviderId === selectedProvider) return;
    onSelectProvider(newProviderId);
  }

  // Strictly update selectedModel in state; NEVER eject/unload VRAM on dropdown change
  function handleSwitchModel(newModelName: string) {
    setModelOpen(false);
    if (newModelName === selectedModel) return;
    onSelectModel(newModelName);
  }

  const handleLoadModelFor = useCallback(
    async (targetModelName: string): Promise<boolean> => {
      if (!canLoadModels || !targetModelName) return false;
      setLoadingStep("loading_weights_to_vram");
      setLoadingMsg(`Checking VRAM headroom for ${targetModelName}...`);
      let ready = false;
      try {
        await loadModelStream(selectedProvider, targetModelName, (progress: LoadLifecycleProgress) => {
          setLoadingStep(progress.step);
          setLoadingMsg(progress.message);
          if (progress.step === "warning" && progress.message) {
            setLruNotice(progress.message);
            setTimeout(() => setLruNotice(null), 6500);
          }
          if (progress.step === "ready") {
            ready = true;
            setIsModelReady(true);
            setIsVramModelLoaded(true);
            setTimeout(() => { setLoadingStep(null); setLoadingMsg(null); }, 1500);
          } else if (progress.step === "error") {
            setTimeout(() => { setLoadingStep(null); setLoadingMsg(null); }, 4500);
          }
        });
        if (!ready) setTimeout(() => { setLoadingStep(null); setLoadingMsg(null); }, 4500);
        await refreshAllState();
      } catch (err: unknown) {
        setLoadingStep("error");
        setLoadingMsg(err instanceof Error ? err.message : "Failed to load model");
        setTimeout(() => { setLoadingStep(null); setLoadingMsg(null); }, 4500);
        return false;
      }
      return true;
    },
    [canLoadModels, selectedProvider, setIsModelReady, setIsVramModelLoaded, refreshAllState]
  );

  function handleLoadModel() {
    void handleLoadModelFor(selectedModel);
  }

  const ensureProviderAndModelReady = useCallback(async (): Promise<boolean> => {
    let provOnlineNow = isProviderOnline;
    if (!provOnlineNow && canManageProviders && selectedProviderObj) {
      await lifecycle.toggleProvider(selectedProviderObj);
      for (let i = 0; i < 35; i++) {
        await new Promise((r) => setTimeout(r, 600));
        const provs = await fetchProviders();
        const found = provs.find((p) => p.name === selectedProvider);
        if (found?.status === "running" || found?.lifecycle_state === "online") {
          setProviders(provs);
          setIsProviderOnline(true);
          provOnlineNow = true;
          break;
        }
      }
    }
    if (!provOnlineNow) return false;

    const mList = await fetchProviderModels(selectedProvider);
    setModels(mList);
    onModelsChange?.(mList);
    const targetModel = selectedModel || mList[0]?.name || mList[0]?.id;
    if (!targetModel) return false;
    if (targetModel !== selectedModel) onSelectModel(targetModel);
    return await handleLoadModelFor(targetModel);
  }, [
    isProviderOnline,
    canManageProviders,
    lifecycle,
    selectedProvider,
    setIsProviderOnline,
    onModelsChange,
    selectedModel,
    onSelectModel,
    handleLoadModelFor,
  ]);

  useEffect(() => {
    if (!enabled) {
      registerEnsureReadyAction(null);
      return;
    }
    registerEnsureReadyAction(ensureProviderAndModelReady);
    return () => registerEnsureReadyAction(null);
  }, [enabled, ensureProviderAndModelReady, registerEnsureReadyAction]);

  async function handleUnload() {
    if (!canLoadModels) return;
    setIsEjecting(true);
    try {
      await unloadAllVram();
      await refreshAllState();
    } catch (e) {
      console.warn("VRAM eject failed:", e);
    } finally {
      setIsEjecting(false);
    }
  }

  return {
    providers, models, vram, loadingStep, loadingMsg, loadElapsed,
    lruNotice, dismissLruNotice: () => setLruNotice(null),
    isEjecting, isVramLoaded,
    providerOpen, setProviderOpen, modelOpen, setModelOpen, providerRef, modelRef,
    handleSwitchProvider, handleSwitchModel, handleLoadModel, handleUnload,
    canManageProviders, ...lifecycle, ...health,
  };
}
