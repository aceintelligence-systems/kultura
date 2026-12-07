"use client";

import { useMemo } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { WebSource } from "@/types/chat";

function preprocessCitations(text: string, sources?: WebSource[]): string {
  if (!sources || sources.length === 0 || !text) return text;
  const parts = text.split(/(```[\s\S]*?```|`[^`\n]+`)/g);
  return parts
    .map((part) => {
      if (part.startsWith("`")) return part;
      return part.replace(/\[(\d+)\](?!\()/g, (match, numStr) => {
        const idx = parseInt(numStr, 10);
        const exists = sources.some((s) => s.index === idx);
        return exists ? `[${numStr}](citation://${idx})` : match;
      });
    })
    .join("");
}

export function MarkdownBody({ content, sources }: { content: string; sources?: WebSource[] }) {
  const processedContent = useMemo(() => preprocessCitations(content, sources), [content, sources]);

  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      components={{
        p: ({ children }) => (
          <p className="mb-3 last:mb-0 leading-7 text-[15px] text-[var(--text-primary)]">{children}</p>
        ),
        strong: ({ children }) => (
          <strong className="font-medium text-[var(--text-primary)]">{children}</strong>
        ),
        em: ({ children }) => <em className="text-[var(--text-secondary)]">{children}</em>,
        h1: ({ children }) => <h1 className="editorial-display text-2xl mb-3 mt-5">{children}</h1>,
        h2: ({ children }) => <h2 className="editorial-display text-xl mb-2 mt-4">{children}</h2>,
        h3: ({ children }) => (
          <h3 className="text-sm font-medium mb-2 mt-3 text-[var(--text-primary)]">{children}</h3>
        ),
        ul: ({ children }) => (
          <ul className="mb-3 ml-4 space-y-1 text-[15px] list-disc text-[var(--text-secondary)]">{children}</ul>
        ),
        ol: ({ children }) => (
          <ol className="mb-3 ml-4 space-y-1 text-[15px] list-decimal text-[var(--text-secondary)]">{children}</ol>
        ),
        li: ({ children }) => <li className="leading-7">{children}</li>,
        code: ({ children, className }) => {
          const isBlock = className?.includes("language-");
          return isBlock ? (
            <code
              className="block rounded-lg p-3.5 my-3 text-xs overflow-x-auto leading-5 font-mono border"
              style={{
                backgroundColor: "var(--bg-shell)",
                color: "var(--text-primary)",
                borderColor: "var(--border-subtle)",
              }}
            >
              {children}
            </code>
          ) : (
            <code
              className="rounded px-1.5 py-0.5 text-xs font-mono border"
              style={{
                backgroundColor: "var(--bg-elevated)",
                color: "var(--accent-warm)",
                borderColor: "var(--border-subtle)",
              }}
            >
              {children}
            </code>
          );
        },
        blockquote: ({ children }) => (
          <blockquote className="pl-3.5 my-2.5 text-sm border-l-2 border-[var(--accent-warm)] text-[var(--text-secondary)]">
            {children}
          </blockquote>
        ),
        a: ({ href, children }) => {
          if (href?.startsWith("citation://")) {
            const idx = parseInt(href.replace("citation://", ""), 10);
            const source = sources?.find((s) => s.index === idx);
            const targetUrl = source?.url || "#";
            return (
              <a
                href={targetUrl}
                target="_blank"
                rel="noopener noreferrer"
                title={source ? `${source.title} (${source.domain})` : `Source [${idx}]`}
                className="inline-flex items-center align-super text-[10px] font-mono font-medium px-1.5 py-0.5 mx-0.5 rounded bg-[var(--bg-elevated)] hover:border-[var(--accent-warm)] text-[var(--accent-warm)] border border-[var(--border-strong)] no-underline transition"
              >
                [{idx}]
              </a>
            );
          }
          return (
            <a href={href} target="_blank" rel="noopener noreferrer" className="text-[var(--accent-warm)] underline">
              {children}
            </a>
          );
        },
        table: ({ children }) => (
          <div className="my-4 w-full overflow-x-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            <table className="w-full min-w-[380px] text-left border-collapse text-xs text-[var(--text-secondary)]">
              {children}
            </table>
          </div>
        ),
        thead: ({ children }) => (
          <thead className="bg-[var(--bg-elevated)] border-b border-[var(--border-subtle)] text-[var(--text-muted)] font-medium uppercase tracking-[0.08em] text-[11px]">
            {children}
          </thead>
        ),
        tbody: ({ children }) => <tbody className="divide-y divide-[var(--border-subtle)]">{children}</tbody>,
        tr: ({ children }) => (
          <tr className="transition-colors hover:bg-[var(--bg-elevated)]/40">{children}</tr>
        ),
        th: ({ children }) => (
          <th className="px-4 py-3 font-medium text-[var(--text-primary)] border-r border-[var(--border-subtle)] last:border-r-0 whitespace-nowrap">
            {children}
          </th>
        ),
        td: ({ children }) => (
          <td className="px-4 py-2.5 text-xs text-[var(--text-secondary)] border-r border-[var(--border-subtle)] last:border-r-0 leading-relaxed align-top">
            {children}
          </td>
        ),
        hr: () => <hr className="my-6 border-[var(--border-subtle)]" />,
      }}
    >
      {processedContent}
    </ReactMarkdown>
  );
}
