"use client";

import { useState, useEffect } from "react";
import { MarketingNav } from "@/components/marketing-nav";
import { MarketingHero } from "@/components/marketing-hero";
import { MarketingPreview } from "@/components/marketing-preview";
import { MarketingSections } from "@/components/marketing-sections";

export default function MarketingPage() {
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
  }, [isDark]);

  return (
    <div
      className="min-h-screen"
      style={{
        backgroundColor: "var(--bg-canvas)",
        color: "var(--text-primary)",
      }}
    >
      <MarketingNav isDark={isDark} onToggleTheme={() => setIsDark((d) => !d)} />
      <main>
        <MarketingHero />
        <MarketingPreview />
        <MarketingSections />
      </main>
    </div>
  );
}
