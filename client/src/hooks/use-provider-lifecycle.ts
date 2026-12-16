"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import type { ProviderLifecycleEvent, ProviderStatus } from "@/types/provider";
import {
  startProviderApi,
  stopProviderApi,
  subscribeProviderStatusStream,
} from "@/lib/provider-lifecycle-api";

export function useProviderLifecycle({
  providers,
  canManageProviders,
  canLoadModels,
  onLifecycleSettled,
  enabled = true,
}: {
  providers: ProviderStatus[];
  canManageProviders: boolean;
  canLoadModels: boolean;
  onLifecycleSettled: () => Promise<void> | void;
  enabled?: boolean;
}) {
  const [eventsByProvider, setEventsByProvider] = useState<Record<string, ProviderLifecycleEvent>>({});
  const streamControllersRef = useRef<Record<string, AbortController>>({});

  const attachStream = useCallback(
    (providerId: string) => {
      if (!enabled || streamControllersRef.current[providerId]) return;
      const ctrl = new AbortController();
      streamControllersRef.current[providerId] = ctrl;

      subscribeProviderStatusStream(
        providerId,
        (evt) => {
          // Remove stale terminal states cached for peer providers: starting one engine
          // takes every other engine offline on the backend, and fresh poll data takes over.
          setEventsByProvider((prev) => {
            const next: Record<string, ProviderLifecycleEvent> = {};
            for (const [key, value] of Object.entries(prev)) {
              const isPeerTerminal =
                key !== providerId &&
                (value.lifecycle_state === "online" ||
                  value.lifecycle_state === "offline" ||
                  value.lifecycle_state === "error");
              if (!isPeerTerminal) next[key] = value;
            }
            next[providerId] = evt;
            return next;
          });
          if (evt.lifecycle_state === "online" || evt.lifecycle_state === "offline" || evt.lifecycle_state === "error") {
            void onLifecycleSettled();
          }
        },
        ctrl.signal
      )
        .catch(() => {})
        .finally(() => {
          delete streamControllersRef.current[providerId];
        });
    },
    [enabled, onLifecycleSettled]
  );

  // Hydrate or reconnect SSE streams only while active on Chat route
  useEffect(() => {
    if (!enabled) {
      Object.values(streamControllersRef.current).forEach((c) => c.abort());
      streamControllersRef.current = {};
      return;
    }
    for (const p of providers) {
      if (p.lifecycle_state === "starting" && !streamControllersRef.current[p.name]) {
        attachStream(p.name);
      }
    }
  }, [enabled, providers, attachStream]);

  useEffect(() => {
    return () => {
      Object.values(streamControllersRef.current).forEach((c) => c.abort());
      streamControllersRef.current = {};
    };
  }, []);

  const toggleProvider = useCallback(
    async (providerObj?: ProviderStatus, providerIdFallback?: string) => {
      const pid = providerObj?.name || providerIdFallback;
      if (!pid) return;
      const mode = providerObj?.provider_mode || (pid === "lmstudio" || pid === "jan" ? "external_bridge" : "docker_managed");
      const liveState = eventsByProvider[pid]?.lifecycle_state || providerObj?.lifecycle_state || (providerObj?.status === "running" ? "online" : "offline");

      if (liveState === "starting" || liveState === "stopping") return;
      if (mode === "docker_managed" && !canManageProviders) return;
      if (mode === "external_bridge" && !canLoadModels) return;

      try {
        if (liveState === "online") {
          setEventsByProvider((prev) => ({
            ...prev,
            [pid]: { provider: pid, stage: "stopping", progress: 0, label: "Stopping", lifecycle_state: "stopping" },
          }));
          const res = await stopProviderApi(pid);
          setEventsByProvider((prev) => ({ ...prev, [pid]: res }));
          await onLifecycleSettled();
        } else {
          setEventsByProvider((prev) => {
            const next: Record<string, ProviderLifecycleEvent> = {};
            for (const [key, value] of Object.entries(prev)) {
              // Drop cached peer states so flipped-offline engines come from fresh backend data.
              if (key !== pid && (value.lifecycle_state === "online" || value.lifecycle_state === "error")) continue;
              next[key] = value;
            }
            next[pid] = {
              provider: pid,
              stage: mode === "external_bridge" ? "booting_runtime" : "starting_container",
              progress: mode === "external_bridge" ? 45 : 20,
              label: mode === "external_bridge" ? "Connecting..." : "Starting 20%",
              lifecycle_state: "starting",
            };
            return next;
          });
          const initial = await startProviderApi(pid);
          setEventsByProvider((prev) => ({ ...prev, [pid]: initial }));
          attachStream(pid);
        }
      } catch (err: unknown) {
        setEventsByProvider((prev) => ({
          ...prev,
          [pid]: {
            provider: pid,
            stage: "error",
            progress: 0,
            label: "Error",
            lifecycle_state: "error",
            error: err instanceof Error ? err.message : "Operation failed",
          },
        }));
      }
    },
    [eventsByProvider, canManageProviders, canLoadModels, attachStream, onLifecycleSettled]
  );

  return { eventsByProvider, toggleProvider };
}
