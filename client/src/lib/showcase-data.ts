export type ShowcaseTabId = "chat" | "hub" | "knowledge" | "energy" | "observability";

export interface ShowcaseWorkloadItem {
  id: ShowcaseTabId;
  tabLabel: string;
  image: string;
  imageAlt: string;
  title: string;
  summary: string;
  specs: string[];
}

export const SHOWCASE_WORKLOADS: ShowcaseWorkloadItem[] = [
  {
    id: "chat",
    tabLabel: "Workspace Chat",
    image: "/images/chatarea.png",
    imageAlt: "Kultura Workspace Chat interface displaying <think> reasoning trace and tok/s telemetry",
    title: "Unified Multi-Provider Workspace",
    summary:
      "Stream responses from Ollama (:11434), llama.cpp (:8080), KoboldCpp (:5001), LM Studio (:1234), and Jan (:1337) with collapsible <think> reasoning blocks, live TTFT, and VRAM slot indicators.",
    specs: ["Ollama | llama.cpp | KoboldCpp", "LM Studio | Jan", "4 GB RTX 3050 Ready"],
  },
  {
    id: "hub",
    tabLabel: "Model Hub",
    image: "/images/modelhub.png",
    imageAlt: "Kultura Hugging Face Model Hub verifying GGUF quantizations against 4 GB GPU VRAM",
    title: "Hugging Face GGUF Hub & VRAM Fit Check",
    summary:
      "Filter repositories by task, architecture, and parameter size, inspect quantization files, verify fit against live 4,096 MB NVIDIA VRAM memory, and stream downloads via SSE.",
    specs: ["GET /api/hub/search", "SSE /api/hub/downloads/stream", "Pre-Flight VRAM Fit"],
  },
  {
    id: "knowledge",
    tabLabel: "Voice, RAG & MCP",
    image: "/images/knowledge.png",
    imageAlt: "Kultura Knowledge Base, Whisper STT, Kokoro TTS, and MCP Tool Gateway panel",
    title: "Private RAG, Local Voice & MCP Tools",
    summary:
      "Upload PDF, DOCX, XLSX, or Markdown via Docling (:5001) into per-user pgvector chunks (BAAI/bge-small-en-v1.5), paired with Whisper STT (:9000), Kokoro TTS (:8880), and JSON-RPC 2.0 MCP tools.",
    specs: ["Docling + PG16 pgvector", "Whisper :9000 | Kokoro :8880", "MCP JSON-RPC 2.0"],
  },
  {
    id: "energy",
    tabLabel: "Energy Ledger",
    image: "/images/energy.png",
    imageAlt: "Kultura Energy & GPU Cost Ledger with 10Hz NVML power integration and break-even economics",
    title: "10 Hz NVML Joule & Break-Even Economics",
    summary:
      "Sample NVIDIA power at 0.1s intervals via trapezoidal integration, subtract calibrated idle baseline (25.0 W default), and compare local cost/1M tokens against cloud API pricing.",
    specs: ["10 Hz NVML Polling", "$0.15/kWh Tariff Ledger", "Break-Even Utilization Curve"],
  },
  {
    id: "observability",
    tabLabel: "Observability",
    image: "/images/observability.png",
    imageAlt: "Kultura Observability Dashboard displaying P50/P95 latency SLOs and service health",
    title: "Admin Observability & Trace Inspector",
    summary:
      "Monitor P50/P95 latency SLOs, token throughput, per-user consumption, retrieval no-result rates, and live microservice health across all gateway and inference containers.",
    specs: ["GET /api/observability/overview", "P50 / P95 Latency SLO", "JSON & CSV Export"],
  },
];
