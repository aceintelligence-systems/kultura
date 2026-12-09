import type { Metadata } from "next";
import { Newsreader, Inter, Geist_Mono } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/context/theme-context";
import { AuthProvider } from "@/context/auth-context";
import { AuthorizationProvider } from "@/context/authorization-context";
import { InferenceSelectionProvider } from "@/context/inference-context";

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
  title: "Kultura | AI Chat & Observability",
  description: "Kultura High-Performance Local AI Gateway & Observability",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${newsreader.variable} ${inter.variable} ${geistMono.variable} light h-full`}
    >
      <body className="h-full antialiased selection:bg-[var(--accent-warm)]/15 selection:text-[var(--text-primary)]">
        <ThemeProvider>
          <AuthProvider>
            <AuthorizationProvider>
              <InferenceSelectionProvider>{children}</InferenceSelectionProvider>
            </AuthorizationProvider>
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
