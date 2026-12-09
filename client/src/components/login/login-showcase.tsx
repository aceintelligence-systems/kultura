import React from "react";
import { Activity, Cpu, Network, ShieldCheck } from "lucide-react";

const FEATURE_ROWS = [
  {
    icon: Network,
    title: "Unified Inference Gateway",
    description:
      "Route requests across Ollama, llama.cpp, KoboldCpp, LM Studio, and Jan through a single OpenAI-compatible endpoint.",
  },
  {
    icon: Cpu,
    title: "Mutual-Exclusion VRAM Orchestration",
    description:
      "Automatically load, swap, and isolate models on consumer GPUs without out-of-memory crashes.",
  },
  {
    icon: Activity,
    title: "10 Hz NVML Telemetry & Joule Metering",
    description:
      "Monitor real-time GPU utilization, memory pressure, and exact energy draw per inference run.",
  },
  {
    icon: ShieldCheck,
    title: "Enterprise RBAC & Audit Logs",
    description:
      "Enforce role-based access control, API key scopes, and workspace isolation on your own hardware.",
  },
];

const SUPPORTED_STACK = [
  "Ollama",
  "llama.cpp",
  "LM Studio",
  "KoboldCpp",
  "Jan",
  "FastAPI",
];

export function LoginShowcase() {
  return (
    <section className="hidden lg:flex relative overflow-hidden items-center justify-center p-8">
      <img
        src="/images/console-backdrop.svg"
        alt=""
        aria-hidden="true"
        className="absolute inset-0 h-full w-full object-cover"
      />

      <div className="relative z-10 max-w-[480px] w-full rounded-2xl bg-white p-8 shadow-[0_20px_50px_rgba(0,0,0,0.08)]">
        <h2 className="editorial-display text-[28px] leading-[1.18] text-[#18181B]">
          Sovereign multi-provider AI infrastructure
        </h2>

        <div className="mt-6 space-y-4">
          {FEATURE_ROWS.map((item) => (
            <div key={item.title} className="flex items-start gap-3.5">
              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#F3F3F2] text-[#18181B]">
                <item.icon className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-[13px] font-medium text-[#18181B] leading-snug">
                  {item.title}
                </h3>
                <p className="mt-0.5 text-xs leading-relaxed text-[#666666]">
                  {item.description}
                </p>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-7 border-t border-[#EAEAE8] pt-5">
          <p className="text-[11px] font-medium uppercase tracking-wider text-[#666666]">
            Supported runtimes & stack
          </p>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {SUPPORTED_STACK.map((runtime) => (
              <div
                key={runtime}
                className="flex h-8 items-center justify-center rounded-lg border border-[#EAEAE8] bg-[#F3F3F2]/70 px-2 text-xs font-medium text-[#18181B]"
              >
                {runtime}
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
