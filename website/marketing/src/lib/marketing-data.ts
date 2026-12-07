import {
  Zap,
  ShieldCheck,
  Cpu,
  Mic,
  BookOpen,
  Wrench,
  type LucideIcon,
} from "lucide-react";

export const DEPLOY_COMMANDS = {
  compose: `curl -sSL https://raw.githubusercontent.com/OMCHOKSI108/kultura/main/docker-compose.yml -o docker-compose.yml
docker compose --profile all up -d`,
  standalone: `docker run -d --name kultura --gpus all \\
  -p 3000:3000 -p 8000:8000 -v kultura_models:/models \\
  omchoksi/kultura:latest`,
} as const;

export interface MarketingFeature {
  icon: LucideIcon;
  eyebrow: string;
  title: string;
  desc: string;
  accent?: boolean;
}

export const FEATURES: MarketingFeature[] = [
  {
    icon: Cpu,
    eyebrow: "01 · Orchestration",
    title: "5 Engines, Zero-Waste VRAM",
    desc: "Switch seamlessly between Ollama, llama.cpp, KoboldCpp, LM Studio, and Jan. Mutual-exclusion orchestration evicts idle models so 4 GB–16 GB GPUs never OOM.",
    accent: true,
  },
  {
    icon: Zap,
    eyebrow: "02 · Telemetry",
    title: "10 Hz Hardware Joule Meter",
    desc: "Samples real NVIDIA GPU wattage via NVML, subtracts calibrated idle baseline, and attributes active electricity cost per user and per API key—tagged MEASURED or ESTIMATED.",
  },
  {
    icon: Mic,
    eyebrow: "03 · Voice",
    title: "Built-In Voice (STT & TTS)",
    desc: "Dictate prompts with Whisper Speech-to-Text and hear replies read aloud via Kokoro TTS, exposed through both the Web UI and OpenAI-compatible /v1/audio/* endpoints.",
  },
  {
    icon: BookOpen,
    eyebrow: "04 · Retrieval",
    title: "Private Per-User RAG",
    desc: "Index PDFs, DOCX, Markdown, and code via Docling + HF TEI Embeddings into PostgreSQL. Every document and chunk is strictly isolated by user RBAC.",
  },
  {
    icon: Wrench,
    eyebrow: "05 · Protocol",
    title: "MCP Tool Gateway",
    desc: "Connect standardized Model Context Protocol tools for filesystem, search, and databases—with automatic outbound tool blocking when KULTURA_OFFLINE=true.",
  },
  {
    icon: ShieldCheck,
    eyebrow: "06 · Governance",
    title: "Enterprise RBAC & Caddy TLS",
    desc: "HttpOnly JWT sessions, double-submit CSRF tokens, non-root containers, restricted Docker socket proxy, and one-command Caddy 2 HTTPS deployment.",
  },
];
