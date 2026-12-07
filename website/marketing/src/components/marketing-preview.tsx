export function MarketingPreview() {
  return (
    <>
      {/* Product Screenshot Showcase */}
      <section
        id="preview"
        className="py-20 border-b"
        style={{
          borderColor: "var(--border-subtle)",
          backgroundColor: "var(--bg-subtle)",
        }}
      >
        <div className="mx-auto max-w-6xl px-6">
          <div className="text-center mb-12">
            <span className="editorial-eyebrow block mb-2.5">Workspace Interface</span>
            <h2 className="editorial-display text-3xl sm:text-4xl">
              Built for Teams, Engineers &amp; Privacy
            </h2>
            <p className="editorial-lead mt-3 text-[0.9375rem] sm:text-[1.0625rem] max-w-2xl mx-auto">
              Every reply surfaces real-time tokens/sec, TTFT, collapsible reasoning traces, and
              verified hardware energy cost.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            <div
              className="rounded-xl border p-3"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-subtle)",
              }}
            >
              <img
                src="/images/chatarea.png"
                alt="Kultura Chat Workspace with Reasoning & Energy Telemetry"
                className="w-full rounded-lg border object-cover"
                style={{ borderColor: "var(--border-subtle)" }}
              />
              <div
                className="px-2 pt-3 pb-1 flex items-center justify-between text-xs"
                style={{ color: "var(--text-muted)" }}
              >
                <span className="font-medium" style={{ color: "var(--text-primary)" }}>
                  Streaming Chat + Thinking Traces + Energy Chip
                </span>
                <span className="tabular-mono" style={{ color: "var(--accent-warm)" }}>
                  J · $ · tok/s · MEASURED
                </span>
              </div>
            </div>

            <div
              className="rounded-xl border p-3"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-subtle)",
              }}
            >
              <img
                src="/images/newchatarea.png"
                alt="Kultura Multi-Provider Model Selector & Workspace"
                className="w-full rounded-lg border object-cover"
                style={{ borderColor: "var(--border-subtle)" }}
              />
              <div
                className="px-2 pt-3 pb-1 flex items-center justify-between text-xs"
                style={{ color: "var(--text-muted)" }}
              >
                <span className="font-medium" style={{ color: "var(--text-primary)" }}>
                  Zero-Waste VRAM Mutual-Exclusion Switching
                </span>
                <span className="tabular-mono" style={{ color: "var(--text-secondary)" }}>
                  5 Engines · 1 Active GPU Slot
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
