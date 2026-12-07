"use client";

import { useEffect, useState } from "react";
import { Zap, Info, X, Volume2, Copy, Check, Trash2 } from "lucide-react";
import type { Message } from "@/types/chat";
import { synthesizeSpeechApi } from "@/lib/api";

export { SourcesStrip, SearchingWebIndicator, GeneratingIndicator } from "./message-indicators";

export function StatsBar({ message, onDelete }: { message: Message; onDelete?: () => void }) {
  const [copied, setCopied] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [liveElapsed, setLiveElapsed] = useState("0.0s");
  const [showEnergyInfo, setShowEnergyInfo] = useState(false);

  useEffect(() => {
    if (message.isStreaming && message.createdAt) {
      const start = new Date(message.createdAt).getTime();
      const timer = setInterval(() => {
        const sec = Math.max(0.1, (Date.now() - start) / 1000).toFixed(1);
        setLiveElapsed(`${sec}s`);
      }, 100);
      return () => clearInterval(timer);
    }
  }, [message.isStreaming, message.createdAt]);

  if (!message.content) return null;

  function copy() {
    navigator.clipboard
      .writeText(message.content)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      })
      .catch(() => {});
  }

  async function speak() {
    if (speaking || !message.content) return;
    setSpeaking(true);
    try {
      const blob = await synthesizeSpeechApi(message.content.slice(0, 4000), "af_heart");
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audio.onended = () => {
        URL.revokeObjectURL(url);
        setSpeaking(false);
      };
      await audio.play();
      return;
    } catch {
      // TTS sidecar unavailable
    }
    setSpeaking(false);
  }

  const energyJoules = message.energyJ ?? 0;
  const costUsd = message.cost ?? 0;
  const isMeasured = message.energyMethod === "measured";

  return (
    <div className="relative mt-3">
      {showEnergyInfo && (
        <div className="absolute bottom-full left-0 mb-2 w-80 p-3.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-strong)] text-[11px] font-sans text-[var(--text-secondary)] z-50">
          <div className="flex items-center justify-between mb-2 pb-1.5 border-b border-[var(--border-subtle)] pr-5">
            <span className="font-medium text-[var(--text-primary)] flex items-center gap-1.5">
              <Zap className="w-3.5 h-3.5 text-[var(--accent-warm)]" /> How is this calculated?
            </span>
            <span className="px-1.5 py-0.5 rounded text-[9px] font-mono border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]">
              {isMeasured ? "MEASURED" : "ESTIMATED"}
            </span>
          </div>

          <div className="space-y-2 text-xs leading-relaxed">
            <div>
              <p className="text-[10px] text-[var(--text-muted)] uppercase tracking-wider font-mono">Energy Equation</p>
              <code className="block bg-[var(--bg-canvas)] border border-[var(--border-subtle)] px-2 py-1 rounded text-[var(--text-primary)] font-mono text-[10px] mt-0.5">
                E = ∫ (P(t) - P_idle) dt [Joules]
              </code>
            </div>
            <div>
              <p className="text-[10px] text-[var(--text-muted)] uppercase tracking-wider font-mono">Cost Equation</p>
              <code className="block bg-[var(--bg-canvas)] border border-[var(--border-subtle)] px-2 py-1 rounded text-[var(--text-primary)] font-mono text-[10px] mt-0.5">
                Cost = (E / 3,600,000) × Tariff + Amortization
              </code>
            </div>
            <div className="pt-1.5 grid grid-cols-2 gap-2 text-[11px] font-mono border-t border-[var(--border-subtle)]">
              <div><span className="text-[var(--text-muted)]">Tariff:</span> ${message.tariff ?? 0.15}/kWh</div>
              <div><span className="text-[var(--text-muted)]">P_idle:</span> {message.idlePowerW ?? 25.0} W</div>
              <div><span className="text-[var(--text-muted)]">Idle Share:</span> {message.idleShareJ?.toFixed(2) ?? "0.00"} J</div>
              <div><span className="text-[var(--text-muted)]">Sensor:</span> {isMeasured ? "NVML 10Hz" : "TDP Model"}</div>
            </div>
          </div>

          <button
            onClick={() => setShowEnergyInfo(false)}
            className="absolute top-2.5 right-2.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] p-0.5 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="flex items-center justify-between gap-4 pt-2 text-[11px] font-mono text-[var(--text-muted)] border-t border-[var(--border-subtle)]">
        <div className="flex flex-wrap items-center gap-2.5">
          {message.isStreaming && (
            <span className="flex items-center gap-1.5 text-[var(--accent-warm)]">
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent-warm)]" />
              <span>streaming</span>
            </span>
          )}

          {!message.isStreaming && (energyJoules > 0 || costUsd > 0) && (
            <div className="flex items-center gap-1.5 px-2 py-0.5 rounded bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
              <Zap className="w-3 h-3 text-[var(--accent-warm)]" />
              <span className="font-medium text-[var(--text-primary)]">{energyJoules.toFixed(1)} J</span>
              <span>·</span>
              <span className="text-emerald-500">
                ${costUsd < 0.0001 ? costUsd.toFixed(6) : costUsd.toFixed(4)}
              </span>
              <span>·</span>
              <button
                onClick={() => setShowEnergyInfo((prev) => !prev)}
                title="How is this calculated?"
                className="hover:text-[var(--text-primary)] text-[var(--text-muted)] transition-colors cursor-pointer"
              >
                <Info className="w-3 h-3" />
              </button>
            </div>
          )}

          {message.tokPerSec !== undefined && message.tokPerSec > 0 && (
            <span className="text-emerald-500 font-medium">{message.tokPerSec} tok/s</span>
          )}
          {message.ttftMs !== undefined && message.ttftMs > 0 && <span>TTFT: {message.ttftMs}ms</span>}
          {message.thinkingTokens !== undefined && message.thinkingTokens > 0 && <span>Think: {message.thinkingTokens} tok</span>}
          {message.tokenCount !== undefined && message.tokenCount > 0 && (
            <span className="text-[var(--text-secondary)]">Out: {message.tokenCount} tok</span>
          )}
          {message.isStreaming ? (
            <span className="text-[var(--text-secondary)] font-medium">{liveElapsed}</span>
          ) : (
            message.responseTimeMs !== undefined &&
            message.responseTimeMs > 0 && <span>{(message.responseTimeMs / 1000).toFixed(2)}s</span>
          )}
        </div>

        <div className="flex items-center gap-1">
          {!message.isStreaming && (
            <button
              onClick={speak}
              title={speaking ? "Speaking..." : "Read aloud (Kokoro TTS)"}
              className={`p-1 rounded transition-colors cursor-pointer ${
                speaking ? "text-[var(--accent-warm)]" : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Volume2 className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            onClick={copy}
            title="Copy"
            className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
          >
            {copied ? <Check size={13} /> : <Copy size={13} />}
          </button>
          {onDelete && (
            <button
              onClick={onDelete}
              title="Delete"
              className="p-1 rounded text-[var(--text-muted)] hover:text-red-500 transition-colors cursor-pointer"
            >
              <Trash2 size={13} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
