"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { AlertCircle, RefreshCw } from "lucide-react";
import {
  fetchRagDocumentsApi,
  uploadRagDocumentApi,
  deleteRagDocumentApi,
  type RagDocument,
  type RagMatch,
} from "@/lib/api";
import {
  fetchRagDocStatusApi,
  fetchSidecarsHealthApi,
  searchRagApi,
  type SidecarsHealthResponse,
} from "@/lib/sidecars-api";
import { KnowledgeStatusCards } from "./knowledge-status-cards";
import { KnowledgeRagPanels } from "./knowledge-rag-panels";

const PENDING_STATES = new Set(["queued", "parsing", "chunking", "embedding"]);

export function KnowledgeView() {
  const [docs, setDocs] = useState<RagDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [queryText, setQueryText] = useState("");
  const [matches, setMatches] = useState<RagMatch[]>([]);
  const [searchLatencyMs, setSearchLatencyMs] = useState<number | null>(null);
  const [querying, setQuerying] = useState(false);
  const [sidecars, setSidecars] = useState<SidecarsHealthResponse | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [docsRes, sidecarRes] = await Promise.all([
        fetchRagDocumentsApi(),
        fetchSidecarsHealthApi(),
      ]);
      setDocs(docsRes);
      setSidecars(sidecarRes);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load capabilities");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // Poll any queued/parsing/chunking/embedding documents until settled
  useEffect(() => {
    const activeIds = docs.filter((d) => PENDING_STATES.has(d.status || "")).map((d) => d.id);
    if (!activeIds.length) return;
    const timer = setInterval(async () => {
      try {
        const updates = await Promise.all(activeIds.map((id) => fetchRagDocStatusApi(id)));
        setDocs((prev) =>
          prev.map((d) => updates.find((u) => u.id === d.id) || d)
        );
      } catch {}
    }, 650);
    return () => clearInterval(timer);
  }, [docs]);

  const handleUpload = async (file: File) => {
    setUploading(true);
    setError(null);
    try {
      const queuedDoc = await uploadRagDocumentApi(file);
      setDocs((prev) => [queuedDoc, ...prev.filter((d) => d.id !== queuedDoc.id)]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (docId: string) => {
    setError(null);
    try {
      await deleteRagDocumentApi(docId);
      setDocs((prev) => prev.filter((d) => d.id !== docId));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Delete failed");
    }
  };

  const handleQuery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!queryText.trim()) return;
    setQuerying(true);
    setError(null);
    try {
      const res = await searchRagApi(queryText.trim(), 4);
      setMatches(res.matches);
      setSearchLatencyMs(res.latency_ms);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Search failed");
    } finally {
      setQuerying(false);
    }
  };

  const mcpTools = sidecars?.mcp?.tools || [];

  return (
    <div className="flex-1 h-full overflow-y-auto px-6 py-8 bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex items-start justify-between gap-4 border-b border-[var(--border-subtle)] pb-5">
          <div>
            <p className="editorial-eyebrow mb-1.5">Knowledge &amp; Sidecars</p>
            <h1 className="editorial-display text-3xl">Knowledge Base (RAG), Voice &amp; MCP Tools</h1>
            <p className="text-sm text-[var(--text-secondary)] mt-1.5">
              Private per-user document indexing, Whisper STT / Kokoro TTS voice sidecars, and Model Context Protocol tools.
            </p>
          </div>
          <button
            onClick={loadAll}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-strong)] hover:bg-[var(--bg-elevated)] text-xs font-medium text-[var(--text-primary)] transition shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/25 text-xs text-red-500 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <KnowledgeStatusCards sidecars={sidecars} mcpToolsCount={mcpTools.length} />

        <KnowledgeRagPanels
          docs={docs}
          fileRef={fileRef}
          uploading={uploading}
          onUpload={handleUpload}
          onDelete={handleDelete}
          queryText={queryText}
          onQueryTextChange={setQueryText}
          querying={querying}
          onQuerySubmit={handleQuery}
          matches={matches}
          searchLatencyMs={searchLatencyMs}
          mcpTools={mcpTools}
        />
      </div>
    </div>
  );
}
