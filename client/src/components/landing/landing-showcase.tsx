"use client";

import React, { useState } from "react";
import { SHOWCASE_WORKLOADS, ShowcaseTabId } from "@/lib/showcase-data";
import { ShowcaseScreenshotStage } from "./showcase-stage";

export function LandingShowcase({ consoleHref = "/login" }: { consoleHref?: string }) {
  const [activeTab, setActiveTab] = useState<ShowcaseTabId>("chat");
  const currentItem =
    SHOWCASE_WORKLOADS.find((w) => w.id === activeTab) ?? SHOWCASE_WORKLOADS[0];

  return (
    <section id="playground" className="mx-auto max-w-6xl px-6 pb-20">
      <div className="rounded-[28px] border border-[#E5E7EB] bg-[#F7F8FB] p-4 shadow-[0_20px_50px_rgba(24,25,32,0.05)] sm:p-8">
        <div className="mb-6 flex flex-col gap-5 border-b border-[#E5E7EB] pb-6">
          <div>
            <p className="editorial-eyebrow">Interactive Control Plane</p>
            <h2 className="editorial-display mt-1.5 text-3xl sm:text-4xl">
              Explore every sovereign workload in one workspace
            </h2>
          </div>

          <div
            role="tablist"
            aria-label="Kultura workspace screenshots"
            className="flex w-fit flex-wrap gap-1.5 rounded-full border border-[#E5E7EB] bg-white p-1.5"
          >
            {SHOWCASE_WORKLOADS.map((tab) => {
              const isSelected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setActiveTab(tab.id)}
                  className={`rounded-full px-4 py-1.5 text-xs font-medium transition-all cursor-pointer ${
                    isSelected
                      ? "bg-[#1E2033] text-white"
                      : "text-[#4B5563] hover:bg-[#F3F4F8] hover:text-[#181920]"
                  }`}
                >
                  {tab.tabLabel}
                </button>
              );
            })}
          </div>
        </div>

        <div className="rounded-3xl border border-[#E5E7EB] bg-white p-4 sm:p-6">
          <ShowcaseScreenshotStage item={currentItem} consoleHref={consoleHref} />
        </div>
      </div>
    </section>
  );
}
