"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { AlertCircle, RefreshCw } from "lucide-react";
import {
  fetchRagDocumentsApi,
  uploadRagDocumentApi,
  deleteRagDocumentApi,
  queryRagApi,
  fetchRagStatusApi,
  fetchAudioStatusApi,
  fetchMcpStatusApi,
  fetchMcpToolsApi,
  type RagDocument,
  type RagMatch,
  type McpTool,
} from "@/lib/api";
import { KnowledgeStatusCards, type CapabilityStatus } from "./knowledge-status-cards";
import { KnowledgeRagPanels } from "./knowledge-rag-panels";

export function KnowledgeView() {
  const [docs, setDocs] = useState<RagDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [queryText, setQueryText] = useState("");
  const [matches, setMatches] = useState<RagMatch[]>([]);
  const [querying, setQuerying] = useState(false);
  const [mcpTools, setMcpTools] = useState<McpTool[]>([]);
  const [status, setStatus] = useState<CapabilityStatus>({});
  const fileRef = useRef<HTMLInputElement>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [docsRes, ragSt, audioSt, mcpSt, tools] = await Promise.all([
        fetchRagDocumentsApi(),
        fetchRagStatusApi(),
        fetchAudioStatusApi(),
        fetchMcpStatusApi(),
        fetchMcpToolsApi(),
      ]);
      setDocs(docsRes);
      setStatus({ rag: ragSt, audio: audioSt, mcp: mcpSt });
      setMcpTools(tools);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load capabilities");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleUpload = async (file: File) => {
    setUploading(true);
    setError(null);
    try {
      await uploadRagDocumentApi(file);
      await loadAll();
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
      setMatches(await queryRagApi(queryText.trim(), 4));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Query failed");
    } finally {
      setQuerying(false);
    }
  };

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

        <KnowledgeStatusCards status={status} mcpToolsCount={mcpTools.length} />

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
          mcpTools={mcpTools}
        />
      </div>
    </div>
  );
}
