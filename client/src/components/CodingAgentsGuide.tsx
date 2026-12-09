"use client";

import { useEffect, useState } from "react";
import { Check, ChevronDown, ChevronUp, Copy, Key, Plus, Sparkles } from "lucide-react";
import type { ApiKey } from "@/types/auth";
import {
  fetchCodingAgentsManifestApi,
  type CodingAgentsManifest,
} from "@/lib/sidecars-api";
import { AgentBrandIcon } from "./agent-brand-icon";

interface CodingAgentsGuideProps {
  selectedAgentId: string;
  onSelectAgent: (id: string) => void;
  apiKeys: ApiKey[];
  createdRawKey?: string | null;
  onOpenKeysTab: () => void;
}

export function CodingAgentsGuide({
  selectedAgentId,
  onSelectAgent,
  apiKeys,
  createdRawKey,
  onOpenKeysTab,
}: CodingAgentsGuideProps) {
  const [manifest, setManifest] = useState<CodingAgentsManifest | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedKeyVal, setSelectedKeyVal] = useState<string>("");
  const [copiedConfig, setCopiedConfig] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [showPrompt, setShowPrompt] = useState(false);

  const activePreview = selectedKeyVal || createdRawKey || (apiKeys[0]?.key_prefix ? `${apiKeys[0].key_prefix}_***` : "");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    fetchCodingAgentsManifestApi(activePreview || undefined)
      .then((res) => {
        if (active) setManifest(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load coding agent integrations");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [activePreview]);

  const agents = manifest?.agents || [];
  const current = agents.find((a) => a.id === selectedAgentId) || agents[0] || null;

  const copyText = (txt: string, kind: "config" | "prompt") => {
    navigator.clipboard.writeText(txt);
    if (kind === "config") {
      setCopiedConfig(true);
      setTimeout(() => setCopiedConfig(false), 1800);
    } else {
      setCopiedPrompt(true);
      setTimeout(() => setCopiedPrompt(false), 1800);
    }
  };

  return (
    <div className="p-6 rounded-xl border bg-[var(--bg-surface)] border-[var(--border-subtle)] space-y-5">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h2 className="editorial-display text-2xl">Coding Agents &amp; IDE Integration</h2>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            Live backend-generated configs and one-click setup prompts synced to your active models &amp; gateway URL
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Key className="w-3.5 h-3.5 text-[var(--accent-warm)]" />
          <span className="text-[11px] font-mono text-[var(--text-muted)]">Active Key:</span>
          {apiKeys.length > 0 ? (
            <select
              value={activePreview}
              onChange={(e) => setSelectedKeyVal(e.target.value)}
              className="px-2.5 py-1 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-strong)] text-xs font-mono text-[var(--text-primary)] outline-none cursor-pointer"
            >
              {createdRawKey && <option value={createdRawKey}>Newly created key ({createdRawKey.slice(0, 14)}...)</option>}
              {apiKeys.map((k) => (
                <option key={k.id} value={`${k.key_prefix}_***`}>
                  {k.name} ({k.key_prefix}...)
                </option>
              ))}
            </select>
          ) : (
            <button
              type="button"
              onClick={onOpenKeysTab}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] text-[11px] font-medium hover:opacity-90 cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              Create Key
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg border border-red-200 bg-red-50 text-xs text-red-600">{error}</div>
      )}

      <div className="flex flex-wrap gap-2">
        {agents.map((agent) => {
          const active = current?.id === agent.id;
          return (
            <button
              key={agent.id}
              type="button"
              onClick={() => onSelectAgent(agent.id)}
              className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-full border transition cursor-pointer ${
                active
                  ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] border-[var(--accent-primary)]"
                  : "bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]"
              }`}
            >
              <AgentBrandIcon id={agent.id} size={13} />
              <span>{agent.name}</span>
            </button>
          );
        })}
      </div>

      {loading && !current ? (
        <div className="p-8 text-center text-xs text-[var(--text-muted)] font-mono border rounded-xl border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
          Loading dynamic integration manifests...
        </div>
      ) : current && (
        <div className="p-4 rounded-xl border bg-[var(--bg-canvas)] border-[var(--border-subtle)] space-y-4">
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-start gap-2.5">
              <div className="p-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)] mt-0.5">
                <AgentBrandIcon id={current.id} size={16} />
              </div>
              <div>
                <h3 className="editorial-eyebrow">{current.name} Setup</h3>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">{current.description}</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-mono text-[var(--text-muted)]">Default Model:</span>
              <span className="text-xs font-mono font-medium px-2.5 py-0.5 rounded bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-primary)]">
                {current.default_model}
              </span>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs text-[var(--text-muted)] font-mono uppercase tracking-wider">
                Config ({current.config_format.toUpperCase()})
              </span>
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => copyText(current.config_snippet, "config")}
                  className="inline-flex items-center gap-1.5 px-3 py-1 text-xs rounded-full bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-[var(--text-primary)] transition font-mono cursor-pointer"
                >
                  {copiedConfig ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                  {copiedConfig ? "Copied ✓" : `Copy ${current.config_format.toUpperCase()}`}
                </button>
                <button
                  type="button"
                  onClick={() => copyText(current.agent_setup_prompt, "prompt")}
                  className="inline-flex items-center gap-1.5 px-3 py-1 text-xs rounded-full bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] hover:opacity-90 transition font-medium cursor-pointer"
                >
                  {copiedPrompt ? <Check className="w-3 h-3" /> : <Sparkles className="w-3 h-3" />}
                  {copiedPrompt ? "Prompt Copied ✓" : "Copy Guide Prompt for Agent"}
                </button>
                <button
                  type="button"
                  onClick={() => setShowPrompt((v) => !v)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <span>View Agent Prompt</span>
                  {showPrompt ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                </button>
              </div>
            </div>

            <pre className="p-4 rounded-lg bg-[var(--bg-shell)] border border-[var(--border-subtle)] text-[var(--text-primary)] font-mono text-xs overflow-x-auto leading-relaxed">
              {current.config_snippet}
            </pre>

            {showPrompt && (
              <div className="p-3.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-strong)] space-y-1.5">
                <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
                  Autonomous Agent Setup Prompt
                </div>
                <p className="text-xs font-mono text-[var(--text-secondary)] whitespace-pre-wrap leading-relaxed">
                  {current.agent_setup_prompt}
                </p>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs pt-1">
            <div className="p-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
              <span className="text-[var(--text-muted)] text-[10px] uppercase tracking-wider block mb-1">Base URL</span>
              <span className="font-mono text-[var(--accent-warm)] break-all">{current.endpoint}</span>
            </div>
            <div className="p-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
              <span className="text-[var(--text-muted)] text-[10px] uppercase tracking-wider block mb-1">Auth Header</span>
              <span className="font-mono text-[var(--text-primary)]">{current.auth_header}</span>
            </div>
            <div className="p-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
              <span className="text-[var(--text-muted)] text-[10px] uppercase tracking-wider block mb-1">Protocol</span>
              <span className="font-mono text-[var(--text-primary)]">{current.protocol}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
