import type { Metadata } from "next";
import { Newsreader, Inter, Geist_Mono } from "next/font/google";
import "./globals.css";

const newsreader = Newsreader({
  subsets: ["latin"],
  weight: "400",
  style: "normal",
  variable: "--font-newsreader",
});

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-inter",
});

const geistMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-geist-mono",
});

export const metadata: Metadata = {
  title: "Kultura — Private Self-Hosted AI Gateway with Real GPU Energy & Cost Metering",
  description:
    "Run a secure, private AI inference gateway on your GPU machine in one command. Multi-provider VRAM orchestration, 10 Hz NVML Joule metering, Voice STT/TTS, RAG, MCP & strict RBAC.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${newsreader.variable} ${inter.variable} ${geistMono.variable} scroll-smooth`}
    >
      <body className="antialiased selection:bg-[var(--accent-warm)]/15 selection:text-[var(--text-primary)]">
        {children}
      </body>
    </html>
  );
}
