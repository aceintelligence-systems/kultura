import React from "react";
import { ArrowUpRight } from "lucide-react";
import { ShowcaseWorkloadItem } from "@/lib/showcase-data";

export function ShowcaseScreenshotStage({
  item,
  onOpenConsole,
}: {
  item: ShowcaseWorkloadItem;
  onOpenConsole: () => void;
}) {
  return (
    <div className="space-y-5">
      <div className="overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white shadow-[0_6px_24px_rgba(24,25,32,0.04)]">
        <img
          src={item.image}
          alt={item.imageAlt}
          className="block h-auto w-full object-cover"
        />
      </div>

      <div className="flex flex-col gap-4 border-t border-[#E5E7EB] pt-5">
        <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
          <h3 className="editorial-display text-2xl text-[#181920]">{item.title}</h3>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {item.specs.map((spec) => (
              <span
                key={spec}
                className="tabular-mono rounded-full border border-[#E5E7EB] bg-[#F7F8FB] px-3 py-1 text-xs text-[#4B5563]"
              >
                {spec}
              </span>
            ))}
            <button
              type="button"
              onClick={onOpenConsole}
              className="inline-flex items-center gap-1 rounded-full bg-[#1E2033] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#111322] transition-colors cursor-pointer"
            >
              Open Live Console
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
        <p className="max-w-3xl text-sm leading-relaxed text-[#4B5563]">{item.summary}</p>
      </div>
    </div>
  );
}
