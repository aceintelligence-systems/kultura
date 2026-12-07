import { Sparkles, Flame, Code2, Cpu } from "lucide-react";

export const SORT_OPTIONS = [
  { id: "downloads", label: "Most Downloaded" },
  { id: "likes", label: "Most Liked" },
  { id: "lastModified", label: "Recently Updated" },
];

export const FILTER_CHIPS = [
  { id: "all", label: "All Models" },
  { id: "fits_vram", label: "Fits my VRAM", icon: Sparkles },
  { id: "reasoning", label: "Reasoning", icon: Flame },
  { id: "coding", label: "Coding", icon: Code2 },
  { id: "small", label: "Small <4B", icon: Cpu },
];

export const PROVIDER_OPTIONS = [
  { id: "ollama", label: "Ollama" },
  { id: "llamacpp", label: "llama.cpp" },
  { id: "koboldcpp", label: "KoboldCpp" },
  { id: "lmstudio", label: "LM Studio" },
  { id: "jan", label: "Jan" },
];

export function formatCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 MB";
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  return `${mb.toFixed(1)} MB`;
}
