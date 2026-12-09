"use client";

import Link from "next/link";
import { OFFICIAL_ECOSYSTEM_LOGOS } from "./official-logos";

export function LandingHero({ consoleHref = "/login" }: { consoleHref?: string }) {
  return (
    <section className="relative flex flex-col justify-between pt-14 md:pt-20 pb-12 bg-transparent overflow-x-clip">
      <div className="relative z-10 mx-auto max-w-4xl px-6 text-center flex flex-col items-center">
        <p className="inline-flex items-center rounded-full bg-white/75 backdrop-blur-md border border-white/60 px-4 py-1.5 text-xs sm:text-sm font-medium tracking-wide text-slate-900 shadow-xs">
          Sovereign Multi-Provider AI Infrastructure
        </p>

        <h1 className="editorial-display mt-7 max-w-4xl text-[42px] sm:text-[56px] md:text-[64px] text-[#181920]">
          AI for all on your own compute
        </h1>

        <p className="mt-4 max-w-2xl text-[16px] md:text-[18px] leading-[1.7] text-[#4B5563]">
          Orchestrate Ollama, llama.cpp, KoboldCpp, LM Studio, and Jan on consumer GPUs with
          mutual-exclusion VRAM management, 10 Hz Joule metering, and strict RBAC.
        </p>

        <div className="flex flex-wrap justify-center items-center gap-3.5 mt-7">
          <Link
            href={consoleHref}
            className="inline-flex items-center justify-center rounded-full px-7 py-3 text-[15px] font-medium text-white bg-[#1E2033] hover:bg-[#111322] transition-colors shadow-sm"
          >
            Sign In to Workspace
          </Link>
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
