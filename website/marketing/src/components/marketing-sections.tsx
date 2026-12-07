import { ArrowRight } from "lucide-react";
import { FEATURES } from "@/lib/marketing-data";

export function MarketingSections() {
  return (
    <>
      {/* Features Grid */}
      <section
        id="features"
        className="py-20 border-b"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        <div className="mx-auto max-w-6xl px-6">
          <div className="text-center mb-14">
            <span className="editorial-eyebrow block mb-2.5">Platform Capabilities</span>
            <h2 className="editorial-display text-3xl sm:text-4xl">
              Complete Self-Hosted AI Infrastructure
            </h2>
            <p className="editorial-lead mt-3 text-[0.9375rem] sm:text-[1.0625rem]">
              Everything your organization needs in one cohesive, RBAC-protected stack.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {FEATURES.map((f) => {
              const Icon = f.icon;
              return (
                <div
                  key={f.title}
                  className="rounded-xl border p-6 transition-colors"
                  style={{
                    backgroundColor: "var(--bg-surface)",
                    borderColor: "var(--border-subtle)",
                  }}
                >
                  <div className="flex items-center justify-between mb-4">
                    <span className="editorial-eyebrow !text-[10px]">{f.eyebrow}</span>
                    <div
                      className="inline-flex p-2 rounded-lg border"
                      style={{
                        backgroundColor: "var(--bg-subtle)",
                        borderColor: "var(--border-subtle)",
                      }}
                    >
                      <Icon
                        className="w-4 h-4"
                        style={{ color: f.accent ? "var(--accent-warm)" : "var(--text-primary)" }}
                      />
                    </div>
                  </div>
                  <h3 className="editorial-display text-xl mb-2">{f.title}</h3>
                  <p className="editorial-lead text-[0.9375rem]">{f.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Architecture Diagram */}
      <section
        id="architecture"
        className="py-20 border-b"
        style={{
          borderColor: "var(--border-subtle)",
          backgroundColor: "var(--bg-subtle)",
        }}
      >
        <div className="mx-auto max-w-5xl px-6 text-center">
          <span className="editorial-eyebrow block mb-2.5">System Topology</span>
          <h2 className="editorial-display text-3xl sm:text-4xl mb-3">
            Hardened Microservice Architecture
          </h2>
          <p className="editorial-lead text-[0.9375rem] sm:text-[1.0625rem] mb-10 max-w-2xl mx-auto">
            Isolated PostgreSQL 16 + pgvector persistence, restricted Docker socket proxy, and
            optional Caddy automatic TLS.
          </p>
          <div
            className="rounded-xl border p-4"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-subtle)",
            }}
          >
            <img
              src="/images/architecture.png"
              alt="Kultura System Architecture"
              className="w-full rounded-lg"
            />
          </div>
        </div>
      </section>

      {/* Bottom CTA & Footer */}
      <footer className="py-16 text-center">
        <div className="mx-auto max-w-3xl px-6">
          <img src="/images/Kultura.png" alt="Kultura Logo" className="mx-auto h-9 w-auto mb-5" />
          <h2 className="editorial-display text-3xl">
            Ready to run private AI on your own GPU?
          </h2>
          <p className="editorial-lead mt-2 text-[0.9375rem]">
            Deploy in 60 seconds with Docker Compose or pull{" "}
            <code
              className="tabular-mono rounded px-1.5 py-0.5 text-xs border"
              style={{
                backgroundColor: "var(--bg-subtle)",
                borderColor: "var(--border-subtle)",
                color: "var(--text-primary)",
              }}
            >
              omchoksi/kultura:latest
            </code>
            .
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <a
              href="https://github.com/OMCHOKSI108/kultura"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 rounded-md px-5 py-2.5 text-sm font-medium transition-opacity hover:opacity-90"
              style={{
                backgroundColor: "var(--accent-primary)",
                color: "var(--accent-primary-fg)",
              }}
            >
              View on GitHub <ArrowRight className="w-4 h-4" />
            </a>
            <a
              href="https://hub.docker.com/r/omchoksi/kultura"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 rounded-md border px-5 py-2.5 text-sm font-medium transition-colors"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-strong)",
                color: "var(--text-primary)",
              }}
            >
              Docker Hub
            </a>
          </div>
          <p className="editorial-eyebrow mt-10 !text-[11px]">
            Kultura AI Inference Gateway · Apache-2.0 License
          </p>
        </div>
      </footer>
    </>
  );
}
