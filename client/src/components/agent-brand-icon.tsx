"use client";

interface AgentBrandIconProps {
  id: string;
  size?: number;
}

export function AgentBrandIcon({ id, size = 14 }: AgentBrandIconProps) {
  switch (id) {
    case "cursor":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <polygon points="12 2 21 7 21 17 12 22 3 17 3 7 12 2" />
          <polyline points="12 22 12 12 21 7" />
          <line x1="12" y1="12" x2="3" y2="7" />
        </svg>
      );
    case "claude-code":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <line x1="12" y1="2.5" x2="12" y2="21.5" />
          <line x1="2.5" y1="12" x2="21.5" y2="12" />
          <line x1="5.2" y1="5.2" x2="18.8" y2="18.8" />
          <line x1="18.8" y1="5.2" x2="5.2" y2="18.8" />
        </svg>
      );
    case "gemini-cli":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor">
          <path d="M12 2C12.7 7.6 16.4 11.3 22 12C16.4 12.7 12.7 16.4 12 22C11.3 16.4 7.6 12.7 2 12C7.6 11.3 11.3 7.6 12 2Z" />
        </svg>
      );
    case "codex-cli":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 3a4.5 4.5 0 0 1 4.2 3 4.5 4.5 0 0 1 2.8 6 4.5 4.5 0 0 1-2.8 6 4.5 4.5 0 0 1-8.4 0A4.5 4.5 0 0 1 5 12a4.5 4.5 0 0 1 2.8-6A4.5 4.5 0 0 1 12 3Z" />
          <circle cx="12" cy="12" r="2.2" />
        </svg>
      );
    default:
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="4 17 10 11 4 5" />
          <line x1="12" y1="19" x2="20" y2="19" />
        </svg>
      );
  }
}
