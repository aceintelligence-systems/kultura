"use client";

import { useRouter } from "next/navigation";
import { LandingPage } from "@/components/landing/landing-page";

export default function OverviewPage() {
  const router = useRouter();
  return <LandingPage onOpenConsole={() => router.push("/")} consoleLabel="Return to Workspace" />;
}
