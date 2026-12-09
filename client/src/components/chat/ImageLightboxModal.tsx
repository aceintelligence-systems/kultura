"use client";

import { useEffect, useState } from "react";
import { Download, X, ZoomIn, ZoomOut } from "lucide-react";

interface ImageLightboxModalProps {
  src: string | null;
  downloadUrl?: string | null;
  filename: string;
  width?: number;
  height?: number;
  onClose: () => void;
}

export function ImageLightboxModal({
  src,
  downloadUrl,
  filename,
  width,
  height,
  onClose,
}: ImageLightboxModalProps) {
  const [zoomed, setZoomed] = useState(false);
  const [naturalDims, setNaturalDims] = useState<{ w: number; h: number } | null>(null);

  useEffect(() => {
    setZoomed(false);
    setNaturalDims(null);
  }, [src]);

  useEffect(() => {
    if (!src) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [src, onClose]);

  if (!src) return null;

  const displayW = width || naturalDims?.w;
  const displayH = height || naturalDims?.h;

  async function handleDownload() {
    const target = downloadUrl || src;
    if (!target) return;
    try {
      const res = await fetch(target, { credentials: "include" });
      if (!res.ok) throw new Error("Download failed");
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = objUrl;
      a.download = filename || "image.webp";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objUrl);
    } catch {
      const a = document.createElement("a");
      a.href = target;
      a.download = filename || "image.webp";
      a.click();
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Preview ${filename}`}
      onClick={onClose}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/80 p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[90vw] flex items-center justify-between gap-3 mb-3 px-4 py-2 rounded-full bg-[#FFFFFF] border border-[#E6E4DF] text-[#1C1C1C]"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="text-xs font-medium truncate max-w-[260px]" title={filename}>
            {filename}
          </span>
          {displayW && displayH && (
            <span className="px-2 py-0.5 rounded-full bg-[#F9F8F6] border border-[#E6E4DF] text-[10px] font-mono text-[#6B6B6B] shrink-0">
              {displayW} × {displayH}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setZoomed((z) => !z)}
            aria-label={zoomed ? "Reset zoom to 1x" : "Zoom in to 2x"}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-mono border border-[#E6E4DF] hover:bg-[#F2F0EC] transition-colors cursor-pointer"
          >
            {zoomed ? <ZoomOut size={12} /> : <ZoomIn size={12} />}
            <span>{zoomed ? "2x" : "1x"}</span>
          </button>
          <button
            type="button"
            onClick={handleDownload}
            aria-label="Download image"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium bg-[#1C1C1C] text-[#F9F8F6] hover:opacity-90 transition-opacity cursor-pointer"
          >
            <Download size={12} />
            <span>Download</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close lightbox"
            className="p-1.5 rounded-full text-[#6B6B6B] hover:text-[#1C1C1C] hover:bg-[#F2F0EC] transition-colors cursor-pointer"
          >
            <X size={14} />
          </button>
        </div>
      </div>

      <div
        onClick={(e) => e.stopPropagation()}
        className={`relative max-h-[85vh] max-w-[90vw] ${
          zoomed ? "overflow-auto" : "overflow-hidden flex items-center justify-center"
        } rounded-xl bg-[#111110] border border-[#2B2927]`}
      >
        <img
          src={src}
          alt={filename}
          onLoad={(e) => {
            const img = e.currentTarget;
            if (img.naturalWidth && img.naturalHeight) {
              setNaturalDims({ w: img.naturalWidth, h: img.naturalHeight });
            }
          }}
          onClick={() => setZoomed((z) => !z)}
          className={`transition-transform duration-200 select-none ${
            zoomed
              ? "scale-200 origin-top-left cursor-zoom-out max-h-[85vh] max-w-[90vw] object-contain"
              : "max-h-[85vh] max-w-[90vw] object-contain cursor-zoom-in"
          }`}
        />
      </div>
    </div>
  );
}
