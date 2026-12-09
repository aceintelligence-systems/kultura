"use client";

import React, { createContext, useCallback, useContext, useRef, useState } from "react";

interface InferenceContextValue {
  selectedProvider: string;
  setSelectedProvider: (provider: string) => void;
  selectedModel: string;
  setSelectedModel: (model: string) => void;
  isModelReady: boolean;
  setIsModelReady: (ready: boolean) => void;
  isProviderOnline: boolean;
  setIsProviderOnline: (online: boolean) => void;
  isVramModelLoaded: boolean;
  setIsVramModelLoaded: (loaded: boolean) => void;
  registerEnsureReadyAction: (fn: (() => Promise<boolean>) | null) => void;
  triggerEnsureReady: () => Promise<boolean>;
}

const InferenceContext = createContext<InferenceContextValue | null>(null);

export function InferenceSelectionProvider({ children }: { children: React.ReactNode }) {
  const [selectedProvider, setSelectedProvider] = useState("ollama");
  const [selectedModel, setSelectedModel] = useState("qwen3.5:4b");
  const [isModelReady, setIsModelReady] = useState(false);
  const [isProviderOnline, setIsProviderOnline] = useState(true);
  const [isVramModelLoaded, setIsVramModelLoaded] = useState(false);
  const ensureReadyRef = useRef<(() => Promise<boolean>) | null>(null);

  const registerEnsureReadyAction = useCallback((fn: (() => Promise<boolean>) | null) => {
    ensureReadyRef.current = fn;
  }, []);

  const triggerEnsureReady = useCallback(async () => {
    if (!ensureReadyRef.current) return false;
    return await ensureReadyRef.current();
  }, []);

  return (
    <InferenceContext.Provider
      value={{
        selectedProvider,
        setSelectedProvider,
        selectedModel,
        setSelectedModel,
        isModelReady,
        setIsModelReady,
        isProviderOnline,
        setIsProviderOnline,
        isVramModelLoaded,
        setIsVramModelLoaded,
        registerEnsureReadyAction,
        triggerEnsureReady,
      }}
    >
      {children}
    </InferenceContext.Provider>
  );
}

export function useInferenceSelection(): InferenceContextValue {
  const ctx = useContext(InferenceContext);
  if (!ctx) {
    throw new Error("useInferenceSelection must be used within InferenceSelectionProvider");
  }
  return ctx;
}
