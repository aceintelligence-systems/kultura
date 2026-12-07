"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

export function ThinkingMarkdown({ content }: { content: string }) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      components={{
        p: ({ children }) => (
          <p className="mb-2.5 last:mb-0 leading-relaxed text-xs" style={{ color: "var(--text-secondary)" }}>
            {children}
          </p>
        ),
        strong: ({ children }) => (
          <strong className="font-medium" style={{ color: "var(--text-primary)" }}>{children}</strong>
        ),
        em: ({ children }) => <em className="italic" style={{ color: "var(--text-muted)" }}>{children}</em>,
        h1: ({ children }) => <h1 className="editorial-display text-sm mb-2 mt-3 first:mt-0">{children}</h1>,
        h2: ({ children }) => <h2 className="editorial-display text-xs mb-1.5 mt-2.5 first:mt-0">{children}</h2>,
        h3: ({ children }) => (
          <h3 className="text-xs font-medium mb-1 mt-2 first:mt-0" style={{ color: "var(--text-primary)" }}>{children}</h3>
        ),
        ul: ({ children }) => (
          <ul className="mb-2.5 ml-4 space-y-1 text-xs list-disc" style={{ color: "var(--text-secondary)" }}>{children}</ul>
        ),
        ol: ({ children }) => (
          <ol className="mb-2.5 ml-4 space-y-1 text-xs list-decimal" style={{ color: "var(--text-secondary)" }}>{children}</ol>
        ),
        li: ({ children }) => <li className="leading-relaxed pl-0.5">{children}</li>,
        code: ({ children, className }) => {
          const isBlock = className?.includes("language-");
          return isBlock ? (
            <code
              className="block rounded-lg p-2.5 my-2 text-[11px] overflow-x-auto leading-5 font-mono border"
              style={{ background: "var(--bg-canvas)", color: "var(--text-secondary)", borderColor: "var(--border-subtle)" }}
            >
              {children}
            </code>
          ) : (
            <code
              className="rounded px-1.5 py-0.5 text-[11px] font-mono border"
              style={{ background: "var(--bg-elevated)", color: "var(--accent-warm)", borderColor: "var(--border-subtle)" }}
            >
              {children}
            </code>
          );
        },
        blockquote: ({ children }) => (
          <blockquote
            className="pl-3 my-2 text-xs border-l-2 italic"
            style={{ borderColor: "var(--border-strong)", color: "var(--text-muted)" }}
          >
            {children}
          </blockquote>
        ),
        a: ({ href, children }) => (
          <a href={href} target="_blank" rel="noopener noreferrer" className="underline" style={{ color: "var(--accent-warm)" }}>
            {children}
          </a>
        ),
      }}
    >
      {content}
    </ReactMarkdown>
  );
}
