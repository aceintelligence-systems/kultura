"use client";

import { LandingNav } from "./landing-nav";
import { LandingHero } from "./landing-hero";
import { LandingShowcase } from "./landing-showcase";
import { LandingAccordion } from "./landing-accordion";
import { LandingApis } from "./landing-apis";
import { LandingDeploy } from "./landing-deploy";

export function LandingPage({
  onOpenConsole,
  consoleLabel = "Open Console",
}: {
  onOpenConsole: () => void;
  consoleLabel?: string;
}) {
  return (
    <div className="min-h-screen w-full overflow-x-clip bg-white text-[#181920]">
      <LandingNav onOpenConsole={onOpenConsole} consoleLabel={consoleLabel} />
      <main>
        <LandingHero onOpenConsole={onOpenConsole} />
        <LandingShowcase onOpenConsole={onOpenConsole} />
        <LandingAccordion />
        <LandingApis onOpenConsole={onOpenConsole} />
        <LandingDeploy onOpenConsole={onOpenConsole} consoleLabel={consoleLabel} />
      </main>
    </div>
  );
}
