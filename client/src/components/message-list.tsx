"use client";

import { useEffect, useRef, useMemo } from "react";
import type { Message } from "@/types/chat";
import { ThinkingBlock } from "./thinking-block";
import { ModelBrandIcon } from "./model-brand-icon";
import { MarkdownBody } from "./message-markdown";
import {
  SourcesStrip,
  SearchingWebIndicator,
  GeneratingIndicator,
  StatsBar,
} from "./message-footer";

function UserMessage({ message }: { message: Message }) {
  return (
    <div className="flex flex-col items-end px-1 gap-2">
      {message.attachments && message.attachments.length > 0 && (
        <div className="flex flex-wrap gap-2 justify-end">
          {message.attachments.map((att) => (
            <div key={att.id} className="rounded-lg overflow-hidden border border-[var(--border-strong)]">
              {att.data && att.type.startsWith("image/") ? (
                <img src={att.data} alt={att.name} className="max-w-[200px] max-h-[140px] object-cover" />
              ) : (
                <div className="px-2.5 py-1 text-xs bg-[var(--bg-surface)] text-[var(--text-secondary)]">
                  {att.name}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      <div
        className="max-w-lg rounded-2xl rounded-tr-sm px-4 py-2.5 text-[15px] border border-[var(--border-subtle)]"
        style={{
          backgroundColor: "var(--bg-elevated)",
          color: "var(--text-primary)",
          lineHeight: 1.6,
        }}
      >
        {message.content}
      </div>
    </div>
  );
}

function AssistantMessage({ message, onDelete }: { message: Message; onDelete?: () => void }) {
  return (
    <div className="flex flex-col px-1">
      <div className="flex items-center gap-2 mb-2 font-mono text-[11px] text-[var(--text-muted)]">
        <div className="w-4 h-4 flex items-center justify-center">
          <ModelBrandIcon modelId={message.model || ""} size={14} />
        </div>
        <span>
          {message.provider ? `${message.provider} · ` : ""}
          <strong className="text-[var(--text-secondary)] font-medium">{message.model || "Local Model"}</strong>
        </span>
      </div>

      {message.isSearching && <SearchingWebIndicator />}

      {message.searchNotice && (
        <div className="text-[11px] font-mono text-[var(--accent-warm)] mb-2">
          Notice: {message.searchNotice}
        </div>
      )}

      {message.sources && message.sources.length > 0 && <SourcesStrip sources={message.sources} />}

      {message.isStreaming && !message.content && !message.thinkingContent && !message.isSearching && (
        <GeneratingIndicator createdAt={message.createdAt} />
      )}

      {(message.isThinking || message.thinkingContent || (message.thinkingSteps?.length ?? 0) > 0) && (
        <ThinkingBlock
          steps={message.thinkingSteps || []}
          thinkingText={message.thinkingContent}
          isThinking={!!message.isThinking}
          durationMs={message.thinkingDuration || 0}
        />
      )}

      {message.content && <MarkdownBody content={message.content} sources={message.sources} />}

      <StatsBar message={message} onDelete={onDelete} />
    </div>
  );
}

export function MessageList({
  messages,
  onDeleteMessage,
}: {
  messages: Message[];
  onDeleteMessage?: (id: string) => void;
}) {
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const isNearBottom =
      typeof window !== "undefined"
        ? window.innerHeight + window.scrollY >= document.body.offsetHeight - 150
        : true;
    if (isNearBottom) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages.length, messages[messages.length - 1]?.content]);

  const renderedItems = useMemo(() => {
    const items: React.ReactNode[] = [];
    let lastAssistant: { provider?: string; model?: string } | null = null;

    for (let i = 0; i < messages.length; i++) {
      const msg = messages[i];

      if (msg.role === "assistant") {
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
                  <strong className="text-[var(--text-primary)]">{msg.model}</strong> | context preserved
                </span>
              </div>
            </div>
          );
        }
        lastAssistant = { provider: msg.provider, model: msg.model };

        items.push(
          <AssistantMessage key={msg.id} message={msg} onDelete={() => onDeleteMessage?.(msg.id)} />
        );
      } else {
        items.push(<UserMessage key={msg.id} message={msg} />);
      }
    }

    return items;
  }, [messages, onDeleteMessage]);

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-2xl px-4 pt-8 pb-36 flex flex-col gap-6">
        {renderedItems}
        <div ref={bottomRef} />
      </div>
    </div>
  );
}
