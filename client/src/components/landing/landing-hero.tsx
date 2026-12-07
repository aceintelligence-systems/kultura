"use client";

import { OFFICIAL_ECOSYSTEM_LOGOS } from "./official-logos";

export function LandingHero({ onOpenConsole }: { onOpenConsole: () => void }) {
  return (
    <section className="relative flex flex-col justify-between pt-14 md:pt-20 pb-12 bg-white overflow-x-clip">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-[900px] h-[380px] opacity-65"
        style={{
          background: "radial-gradient(ellipse at 50% 25%, #EEF2FF 0%, #F7F8FC 45%, transparent 75%)",
        }}
      />

      <div className="relative z-10 mx-auto max-w-4xl px-6 text-center flex flex-col items-center">
        <div className="flex flex-col items-center gap-2 w-fit">
          <div
            className="w-full h-px"
            style={{ background: "radial-gradient(circle, #818CF8 0%, transparent 100%)" }}
            aria-hidden="true"
          />
          <p className="px-8 text-[#3A43A8] text-xs sm:text-sm font-medium tracking-wide">
            Sovereign Multi-Provider AI Infrastructure
          </p>
          <div
            className="w-full h-px"
            style={{ background: "radial-gradient(circle, #818CF8 0%, transparent 100%)" }}
            aria-hidden="true"
          />
        </div>

        <h1 className="editorial-display mt-7 max-w-4xl text-[42px] sm:text-[56px] md:text-[64px] text-[#181920]">
          AI for all on your own compute
        </h1>

        <p className="mt-4 max-w-2xl text-[16px] md:text-[18px] leading-[1.7] text-[#4B5563]">
          Orchestrate Ollama, llama.cpp, KoboldCpp, LM Studio, and Jan on consumer GPUs with
          mutual-exclusion VRAM management, 10 Hz Joule metering, and strict RBAC.
        </p>

        <div className="flex flex-wrap justify-center items-center gap-3.5 mt-7">
          <button
            type="button"
            onClick={onOpenConsole}
            className="inline-flex items-center justify-center rounded-full px-7 py-3 text-[15px] font-medium text-white bg-[#1E2033] hover:bg-[#111322] transition-colors shadow-sm cursor-pointer"
          >
            Sign In to Workspace
          </button>
          <a
            href="#playground"
            className="inline-flex items-center justify-center rounded-full px-7 py-3 text-[15px] font-medium text-[#1E2033] bg-white hover:bg-[#F7F8FB] border border-[#D1D5DB] transition-colors"
          >
            Explore Platform
          </a>
        </div>
      </div>

      <div className="relative z-10 mt-16 md:mt-20 flex flex-col items-center gap-5 w-full">
        <p className="editorial-eyebrow !text-[11px] tracking-[0.18em]">
          Engineers build natively with
        </p>

        <div className="w-full overflow-hidden marquee-fade-mask py-2">
          <div className="animate-kultura-marquee items-center gap-5">
            {[...OFFICIAL_ECOSYSTEM_LOGOS, ...OFFICIAL_ECOSYSTEM_LOGOS].map((item, idx) => (
              <div
                key={`${item.id}-${idx}`}
                className="flex items-center gap-2.5 px-5 py-2 rounded-full border border-[#E5E7EB] bg-white text-xs font-medium text-[#181920] whitespace-nowrap shrink-0 shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
              >
                <span className="text-[#181920] flex items-center">{item.mark}</span>
                <span>{item.name}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
