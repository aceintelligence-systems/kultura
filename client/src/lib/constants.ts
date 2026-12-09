/**
 * Kultura Unified Client Constants
 * Centralized constants for themes, views, coding agents, and observability.
 */

export const THEME_DARK = "dark";
export const THEME_LIGHT = "light";

export type Theme = typeof THEME_DARK | typeof THEME_LIGHT;

export const VIEWS = {
  CHAT: "chat",
  HUB: "hub",
  USERS: "users",
  OBSERVABILITY: "observability",
  SETTINGS: "settings",
} as const;

export type ActiveView = (typeof VIEWS)[keyof typeof VIEWS];

export const WINDOW_60M = "60m";
export const WINDOW_24H = "24h";
export const WINDOW_7D = "7d";

export const TIME_RANGES = [
  { label: "Last 60 minutes", value: WINDOW_60M },
  { label: "Last 24 hours", value: WINDOW_24H },
  { label: "Last 7 days", value: WINDOW_7D },
] as const;

export const REFRESH_10S = 10000;
export const REFRESH_30S = 30000;
export const REFRESH_60S = 60000;
export const REFRESH_OFF = 0;

export const AUTO_REFRESH_INTERVALS = [
  { label: "Refresh 10s", value: REFRESH_10S },
  { label: "Refresh 30s", value: REFRESH_30S },
  { label: "Refresh 60s", value: REFRESH_60S },
  { label: "Off", value: REFRESH_OFF },
] as const;

export const SLO_LATENCY_SECONDS = 3.0;

export const HUB_CATEGORIES = [
  { id: "all", label: "All Models" },
  { id: "text-generation", label: "LLM & Chat" },
  { id: "code", label: "Code & Reasoning" },
  { id: "image", label: "Vision & Image" },
  { id: "audio", label: "Audio & Voice" },
  { id: "video", label: "Video" },
] as const;
