"use client";

import { LandingNav } from "./landing-nav";
import { LandingHero } from "./landing-hero";
import { LandingShowcase } from "./landing-showcase";
import { LandingAccordion } from "./landing-accordion";
import { LandingApis } from "./landing-apis";
import { LandingDeploy } from "./landing-deploy";

export function LandingPage({
  consoleHref = "/login",
  consoleLabel = "Open Console",
}: {
  consoleHref?: string;
  consoleLabel?: string;
}) {
  return (
    <div className="min-h-screen w-full overflow-x-clip bg-white text-[#181920]">
      <div className="relative isolate overflow-hidden bg-white">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[620px]"
        >
          <div
            className="absolute -top-24 left-1/2 h-[580px] w-[140%] max-w-[1600px] -translate-x-1/2"
            style={{
              background:
                "radial-gradient(62% 56% at 50% 34%, #B5CEFF 0%, #DCE7FF 45%, rgba(220, 231, 255, 0) 78%)",
            }}
          />
          <div
            className="absolute top-[52px] left-1/2 h-[220px] w-[500px] sm:w-[680px] -translate-x-1/2 rounded-full opacity-80 blur-[70px]"
            style={{
              background:
                "radial-gradient(ellipse at 50% 50%, #FF6A1A 0%, #FF8533 44%, rgba(255, 133, 51, 0) 76%)",
            }}
          />
          <div className="absolute inset-x-0 top-0 h-[90px] bg-gradient-to-b from-white/80 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-white to-transparent" />
        </div>

        <LandingNav consoleHref={consoleHref} consoleLabel={consoleLabel} />
        <LandingHero consoleHref={consoleHref} />
      </div>

      <main>
        <LandingShowcase consoleHref={consoleHref} />
        <LandingAccordion />
        <LandingApis consoleHref={consoleHref} />
        <LandingDeploy consoleHref={consoleHref} consoleLabel={consoleLabel} />
      </main>
    </div>
  );
}
