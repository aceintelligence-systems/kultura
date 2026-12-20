"use client";

import { useEffect, useRef, useMemo, useState, useCallback } from "react";
import { ArrowDown, Wrench } from "lucide-react";
import type { Message } from "@/types/chat";
import { ThinkingBlock } from "./thinking-block";
import { ModelBrandIcon } from "./model-brand-icon";
import { MarkdownBody } from "./message-markdown";
import { UserMessage } from "./user-message";
import {
  SourcesStrip,
  SearchingWebIndicator,
  GeneratingIndicator,
  StatsBar,
} from "./message-footer";

function formatSourceResolutionBadge(message: Message): string | null {
  if (!message.kbChecked && !message.webChecked && !message.sourceMode) return null;
  const kb = message.kbMatches ?? 0;
  const web = message.webMatches ?? 0;
  if (message.sourceMode === "kb+web" || (kb > 0 && web > 0)) {
    return `KB: ${kb} ${kb === 1 ? "match" : "matches"} · Web: ${web} ${web === 1 ? "result" : "results"}`;
  }
  if (message.sourceMode === "kb" || kb > 0) {
    return `KB: ${kb} ${kb === 1 ? "match" : "matches"}`;
  }
  if (message.sourceMode === "web" || web > 0) {
    return message.kbChecked ? `KB: 0 matches → Web: ${web} ${web === 1 ? "result" : "results"}` : `Web: ${web} ${web === 1 ? "result" : "results"}`;
  }
  if (message.kbChecked) {
    return "KB: 0 matches → General Knowledge";
  }
  return null;
}

function AssistantMessage({ message }: { message: Message }) {
  const sourceBadge = formatSourceResolutionBadge(message);
  const hasThinkingBlock = Boolean(
    message.isThinking || message.thinkingContent || (message.thinkingSteps?.length ?? 0) > 0
  );

  return (
    <div className="flex flex-col px-1">
      <div className="flex items-center justify-between gap-2 mb-2 font-mono text-[11px] text-[var(--text-muted)]">
        <div className="flex items-center gap-2">
          <div className="w-4 h-4 flex items-center justify-center">
            <ModelBrandIcon modelId={message.model || ""} size={14} />
          </div>
          <span>
            {message.provider ? `${message.provider} · ` : ""}
            <strong className="text-[var(--text-secondary)] font-medium">{message.model || "Local Model"}</strong>
          </span>
        </div>
        {sourceBadge && !hasThinkingBlock && (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
            {sourceBadge}
          </span>
        )}
      </div>

      {message.isSearching && <SearchingWebIndicator />}

      {message.searchNotice && (
        <div className="text-[11px] font-mono text-[var(--accent-warm)] mb-2">
          Notice: {message.searchNotice}
        </div>
      )}

      {message.routingNotice && (
        <div className="text-[11px] font-mono text-[var(--text-secondary)] mb-2 flex items-center gap-1.5">
          <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent-warm)] shrink-0" />
          <span>{message.routingNotice}</span>
        </div>
      )}

      {message.sources && message.sources.length > 0 && <SourcesStrip sources={message.sources} />}

      {message.isStreaming && !message.content && !message.thinkingContent && !message.isSearching && !(message.toolCalls?.length) && (
        <GeneratingIndicator createdAt={message.createdAt} />
      )}

      {hasThinkingBlock && (
        <ThinkingBlock
          steps={message.thinkingSteps || []}
          thinkingText={message.thinkingContent}
          isThinking={!!message.isThinking}
          durationMs={message.thinkingDuration || 0}
          thinkLevel={message.thinkLevel}
          thinkTokens={message.thinkingTokens}
          thinkBudget={message.thinkBudget}
          thinkCapped={message.thinkCapped}
          sourceBadge={sourceBadge}
        />
      )}

      {message.toolCalls && message.toolCalls.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-2.5">
          {message.toolCalls.map((tc) => {
            const preview = tc.error
              ? tc.error
              : tc.result !== undefined
                ? (typeof tc.result === "string" ? tc.result : JSON.stringify(tc.result)).slice(0, 72)
                : "running…";
            return (
              <div
                key={tc.id}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-mono ${
                  tc.error
                    ? "bg-red-950/30 border-red-500/40 text-red-300"
                    : "bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)]"
                }`}
                title={tc.error || (tc.result !== undefined ? JSON.stringify(tc.result) : tc.name)}
              >
                <Wrench size={11} className="text-[var(--accent-warm)] shrink-0" />
                <span className="font-semibold text-[var(--text-primary)]">{tc.name}</span>
                <span className="text-[var(--text-muted)] truncate max-w-[220px]">→ {preview}</span>
              </div>
            );
          })}
        </div>
      )}

      {message.content && <MarkdownBody content={message.content} sources={message.sources} />}

      <StatsBar message={message} />
    </div>
  );
}

function SystemCheckpointMessage({ message }: { message: Message }) {
  return (
    <div
      className="rounded-xl border px-4 py-3 text-xs"
      style={{
        backgroundColor: "var(--bg-subtle)",
        borderColor: "var(--border-subtle)",
        color: "var(--text-secondary)",
      }}
    >
      <div className="flex items-center gap-2 mb-1.5 font-mono text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
        <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent-warm)]" />
        <span>Context Checkpoint</span>
      </div>
      <MarkdownBody content={message.content} />
    </div>
  );
}

export function MessageList({
  messages,
  isGenerating = false,
  supportsVision = true,
  onEditMessage,
}: {
  messages: Message[];
  isGenerating?: boolean;
  supportsVision?: boolean;
  onEditMessage?: (id: string, newContent: string, updatedAttachments?: import("@/types/chat").FileAttachment[]) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const isUserAtBottomRef = useRef(true);
  const [isUserAtBottom, setIsUserAtBottom] = useState(true);
  const prevLenRef = useRef(messages.length);

  const checkAtBottom = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight <= 40;
    isUserAtBottomRef.current = atBottom;
    setIsUserAtBottom(atBottom);
  }, []);

  const scrollToBottom = useCallback((smooth = false) => {
    const el = containerRef.current;
    if (!el) return;
    isUserAtBottomRef.current = true;
    setIsUserAtBottom(true);
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "auto" });
  }, []);

  useEffect(() => {
    // Re-engage auto-scroll when the user submits a new prompt turn
    if (messages.length > prevLenRef.current) {
      const last = messages[messages.length - 1];
      if (last?.role === "user" || messages[messages.length - 2]?.role === "user") {
        scrollToBottom(false);
      }
    }
    prevLenRef.current = messages.length;
  }, [messages, scrollToBottom]);

  useEffect(() => {
    if (isUserAtBottomRef.current && containerRef.current) {
      containerRef.current.scrollTop = containerRef.current.scrollHeight;
    }
  }, [messages]);

  const renderedItems = useMemo(() => {
    const items: React.ReactNode[] = [];
    let lastAssistant: { provider?: string; model?: string } | null = null;

    for (let i = 0; i < messages.length; i++) {
      const msg = messages[i];

      if (msg.role === "system") {
        items.push(<SystemCheckpointMessage key={msg.id} message={msg} />);
      } else if (msg.role === "assistant") {
        if (
          lastAssistant !== null &&
          (msg.provider !== lastAssistant.provider || msg.model !== lastAssistant.model) &&
          (msg.provider || msg.model)
        ) {
          items.push(
            <div key={`divider-${msg.id}`} className="flex items-center justify-center my-4">
              <div className="flex items-center gap-2 px-3.5 py-1 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[11px] font-mono text-[var(--text-muted)]">
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent-warm)]" />
                <span>
                  Switched to <strong className="text-[var(--text-primary)]">{msg.provider || "local"}</strong> ·{" "}
                  <strong className="text-[var(--text-primary)]">{msg.model}</strong>
                </span>
              </div>
            </div>
          );
        }
        lastAssistant = { provider: msg.provider, model: msg.model };
        items.push(<AssistantMessage key={msg.id} message={msg} />);
      } else {
        items.push(
          <UserMessage
            key={msg.id}
            message={msg}
            isGenerating={isGenerating}
            supportsVision={supportsVision}
            onEditSubmit={onEditMessage}
          />
        );
      }
    }

    return items;
  }, [messages, isGenerating, supportsVision, onEditMessage]);

  const anyStreaming = messages.some((m) => m.isStreaming);

  return (
    <div className="relative flex-1 min-h-0 flex flex-col">
      <div
        ref={containerRef}
        onScroll={checkAtBottom}
        onWheel={(e) => {
          if (e.deltaY < 0) {
            isUserAtBottomRef.current = false;
            setIsUserAtBottom(false);
          }
        }}
        onTouchMove={checkAtBottom}
        className="flex-1 overflow-y-auto"
      >
        <div className="mx-auto w-full max-w-2xl px-4 pt-8 pb-36 flex flex-col gap-6">
          {renderedItems}
        </div>
      </div>

      {!isUserAtBottom && (anyStreaming || messages.length > 2) && (
        <div className="pointer-events-none absolute bottom-4 inset-x-0 flex justify-center z-20">
          <button
            type="button"
            onClick={() => scrollToBottom(true)}
            className="pointer-events-auto flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)] shadow-sm transition cursor-pointer"
          >
            <ArrowDown size={12} className="text-[var(--accent-warm)]" />
            <span>Scroll to bottom</span>
          </button>
        </div>
      )}
    </div>
  );
}
