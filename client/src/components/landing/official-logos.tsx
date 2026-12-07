import React from "react";

export interface OfficialLogoItem {
  id: string;
  name: string;
  mark: React.ReactNode;
}

export const OFFICIAL_ECOSYSTEM_LOGOS: OfficialLogoItem[] = [
  {
    id: "nvidia",
    name: "NVIDIA CUDA",
    mark: (
      <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M9.8 6.4v2.1c4-.3 7.1 2.2 7.1 5.5 0 3.2-2.7 5.5-7.1 5.8v1.8c5.3-.3 9-3.4 9-7.6 0-4.3-3.7-7.4-9-7.6zm0 4.2v2.1c1.8-.2 3.1.8 3.1 2.2 0 1.3-1.2 2.2-3.1 2.4v1.8c2.9-.2 5-1.9 5-4.2 0-2.4-2.1-4.1-5-4.3zM2 4v16h5.8V4H2z" />
      </svg>
    ),
  },
  {
    id: "ollama",
    name: "Ollama",
    mark: (
      <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <path d="M7 9c0-2.8 1.5-5 5-5s5 2.2 5 5v2.5c1.3.8 2 2.1 2 3.7 0 2.7-2.6 4.8-7 4.8s-7-2.1-7-4.8c0-1.6.7-2.9 2-3.7V9z" />
        <circle cx="9.8" cy="13.5" r="0.9" fill="currentColor" stroke="none" />
        <circle cx="14.2" cy="13.5" r="0.9" fill="currentColor" stroke="none" />
        <path d="M8.5 5.5L7.5 3M15.5 5.5L16.5 3" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    id: "huggingface",
    name: "Hugging Face",
    mark: (
      <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
        <circle cx="12" cy="11.5" r="8" />
        <circle cx="9.5" cy="10" r="0.9" fill="currentColor" stroke="none" />
        <circle cx="14.5" cy="10" r="0.9" fill="currentColor" stroke="none" />
        <path d="M9 13.5c.8 1.2 2 1.8 3 1.8s2.2-.6 3-1.8" strokeLinecap="round" />
        <path d="M4.5 15.5l2.5-1.5M19.5 15.5L17 14" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    id: "postgresql",
    name: "PostgreSQL 16",
    mark: (
      <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
        <path d="M16.5 6.5C15.2 4.6 13.4 4 11.5 4 8 4 5.5 6.8 5.5 10.6c0 2.6 1 4.5 2.5 5.4v3c0 .8.6 1.5 1.4 1.5h1.1c.8 0 1.4-.7 1.4-1.5v-1.8c.5.1 1.1.1 1.6 0v3.3c0 .8.7 1.5 1.5 1.5s1.5-.7 1.5-1.5v-5.5c1.5-1.1 2-3.2 2-5.2 0-1.4-.5-2.6-2-3.3z" />
        <circle cx="9.5" cy="9.5" r="0.8" fill="currentColor" stroke="none" />
      </svg>
    ),
  },
  {
    id: "docker",
    name: "Docker",
    mark: (
      <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M6 10h2.5V7.5H6V10zm3.5 0H12V7.5H9.5V10zm3.5 0h2.5V7.5H13V10zm-3.5-3.5H12V4H9.5v2.5zM21.8 12.2c-.5-.4-1.6-.6-2.4-.3-.2-1-.9-1.9-1.7-2.4l-.4-.3-.3.4c-.5.7-.6 1.8-.1 2.7H2.2c-.2 2.4.7 4.7 2.4 6.1 1.5 1.2 3.5 1.9 5.9 1.9 5.2 0 9.1-2.4 10.9-7.1.8 0 1.7-.3 2.1-1 .2-.3.2-.6-.1-.8z" />
      </svg>
    ),
  },
  {
    id: "fastapi",
    name: "FastAPI",
    mark: (
      <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M12 2a10 10 0 100 20 10 10 0 000-20zm-.5 15.8v-4.3H8.3L13.5 6.2v4.3h3.2l-5.2 7.3z" />
      </svg>
    ),
  },
  {
    id: "nextjs",
    name: "Next.js 16",
    mark: (
      <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10c2.2 0 4.24-.71 5.89-1.92L9.3 8.9V16H7.8V7.2h1.68l7.32 9.48A8.03 8.03 0 0020 12c0-4.42-3.58-8-8-8h3v8h1.5V7.2H15V4.5A9.93 9.93 0 0012 2z" />
      </svg>
    ),
  },
  {
    id: "openai",
    name: "OpenAI /v1 API",
    mark: (
      <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
        <polygon points="12 3 19.8 7.5 19.8 16.5 12 21 4.2 16.5 4.2 7.5 12 3" />
        <circle cx="12" cy="12" r="2.8" />
      </svg>
    ),
  },
  {
    id: "cursor",
    name: "Cursor IDE",
    mark: (
      <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
        <path d="M12 3l8 4.6v8.8L12 21l-8-4.6V7.6L12 3z" />
        <path d="M12 12l8-4.4M12 12v9M12 12L4 7.6" />
      </svg>
    ),
  },
  {
    id: "claude",
    name: "Claude Code",
    mark: (
      <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M11 2h2v7.2l5.1-5.1 1.4 1.4-5.1 5.1H22v2h-7.6l5.1 5.1-1.4 1.4-5.1-5.1V22h-2v-7.6l-5.1 5.1-1.4-1.4 5.1-5.1H2v-2h7.6L4.5 5.5l1.4-1.4 5.1 5.1V2z" />
      </svg>
    ),
  },
];
