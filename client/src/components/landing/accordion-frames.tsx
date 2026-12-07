import React from "react";

export type AccordionColumnId = "routing" | "ledger" | "quant" | "rbac" | "integrations";

export function AccordionMockFrame({ id }: { id: AccordionColumnId }) {
  if (id === "routing") {
    const engines = [
      { engine: "Ollama Native", detail: ":11434 | keep_alive: 0" },
      { engine: "llama.cpp CUDA", detail: ":8080 | llama-server" },
      { engine: "KoboldCpp CUDA", detail: ":5001 | GGUF + mmproj" },
      { engine: "LM Studio & Jan", detail: ":1234 / :1337 | Host Bridge" },
    ];
    return (
      <div className="rounded-2xl border border-[#E5E7EB] bg-[#F7F8FB] p-3">
        <p className="tabular-mono mb-2 text-[11px] font-medium text-[#6B7280]">
          Unified Orchestrator | 5 Inference Providers
        </p>
        <div className="space-y-1.5">
          {engines.map((e) => (
            <div
              key={e.engine}
              className="flex items-center justify-between rounded-xl border border-[#E5E7EB] bg-white px-3 py-1.5 text-xs"
            >
              <span className="font-medium text-[#181920]">{e.engine}</span>
              <span className="tabular-mono text-[#6B7280]">{e.detail}</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (id === "ledger") {
    const rows = [
      { model: "qwen3.5:4b", joules: "64.2 J", perM: "$0.00148", speed: "68.4 tok/s" },
      { model: "qwen2.5-coder:3b", joules: "92.8 J", perM: "$0.00176", speed: "61.2 tok/s" },
      { model: "llama3.2:3b", joules: "136.4 J", perM: "$0.00192", speed: "57.8 tok/s" },
    ];
    return (
      <div className="overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white">
        <div className="flex items-center justify-between border-b border-[#E5E7EB] bg-[#F7F8FB] px-3 py-2 text-[11px] font-medium text-[#181920]">
          <span>GET /api/ledger/models/cost-per-1m</span>
          <span className="tabular-mono text-[#059669]">10 Hz NVML</span>
        </div>
        <table className="w-full text-left text-[11px]">
          <thead className="border-b border-[#E5E7EB] bg-[#FAFAFC] text-[#6B7280]">
            <tr>
              <th className="px-3 py-1.5 font-medium">Model</th>
              <th className="px-2 py-1.5 font-medium">Active</th>
              <th className="px-2 py-1.5 font-medium">Cost / 1M</th>
              <th className="px-3 py-1.5 text-right font-medium">Speed</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E5E7EB] text-[#181920]">
            {rows.map((r) => (
              <tr key={r.model}>
                <td className="px-3 py-1.5 font-medium">{r.model}</td>
                <td className="tabular-mono px-2 py-1.5 text-[#C85A32]">{r.joules}</td>
                <td className="tabular-mono px-2 py-1.5">{r.perM}</td>
                <td className="tabular-mono px-3 py-1.5 text-right text-[#059669]">{r.speed}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (id === "quant") {
    const quants = [
      { label: "llama3.2:3b | Q4_K_M", vram: "2.02 GB", pct: "49%" },
      { label: "qwen3.5:4b | Q4_K_M", vram: "2.84 GB", pct: "69%" },
      { label: "10m Auto-Unload TTL", vram: "0.00 GB idle", pct: "0%" },
    ];
    return (
      <div className="space-y-2 rounded-2xl border border-[#E5E7EB] bg-[#F7F8FB] p-3">
        <p className="tabular-mono text-[11px] font-medium text-[#6B7280]">
          Zero-Waste Manager | 4,096 MB VRAM Target
        </p>
        {quants.map((q) => (
          <div key={q.label} className="rounded-xl border border-[#E5E7EB] bg-white p-2.5">
            <div className="flex justify-between text-xs">
              <span className="font-medium text-[#181920]">{q.label}</span>
              <span className="tabular-mono text-[#4B5563]">{q.vram}</span>
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#EEF2FF]">
              <div style={{ width: q.pct }} className="h-full rounded-full bg-[#4F5CD9]" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (id === "rbac") {
    const policies = [
      { role: "role: admin", scope: "Users, Model Hub, Observability", guard: "HttpOnly JWT + CSRF" },
      { role: "role: user", scope: "Chat, API Keys, Private RAG", guard: "Isolated Sessions" },
      { role: "air-gap mode", scope: "KULTURA_OFFLINE=true", guard: "0 Outbound Egress" },
    ];
    return (
      <div className="overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white">
        <div className="border-b border-[#E5E7EB] bg-[#F7F8FB] px-3 py-2 text-[11px] font-medium text-[#181920]">
          Hardened Security & Non-Root Isolation
        </div>
        <div className="divide-y divide-[#E5E7EB]">
          {policies.map((p) => (
            <div key={p.role} className="flex items-center justify-between px-3 py-2 text-xs">
              <div>
                <p className="tabular-mono font-medium text-[#181920]">{p.role}</p>
                <p className="text-[11px] text-[#6B7280]">{p.scope}</p>
              </div>
              <span className="tabular-mono rounded-full border border-[#E5E7EB] bg-[#F7F8FB] px-2.5 py-0.5 text-[11px] text-[#4B5563]">
                {p.guard}
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  const tools = ["Cursor", "Claude Code", "Continue.dev", "Aider", "Cline", "MCP Gateway", "OpenAI /v1 SDK", "PostgreSQL 16"];
  return (
    <div className="rounded-2xl border border-[#E5E7EB] bg-[#F7F8FB] p-3">
      <p className="tabular-mono mb-2.5 text-[11px] font-medium text-[#6B7280]">
        Coding Agents & Standard Endpoints | :8000/v1
      </p>
      <div className="flex flex-wrap gap-1.5">
        {tools.map((tool) => (
          <span
            key={tool}
            className="rounded-full border border-[#E5E7EB] bg-white px-3 py-1 text-xs font-medium text-[#181920]"
          >
            {tool}
          </span>
        ))}
      </div>
    </div>
  );
}
