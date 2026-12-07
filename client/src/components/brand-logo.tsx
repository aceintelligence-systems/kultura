/**
 * Kultura K — pixel mosaic mark.
 * Styled in the Swiss-minimalist Warm Alabaster, Stone, and Terracotta palette.
 */

function KGlyph({ size }: { size: number }) {
  const v = 10;
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${v} ${v}`}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      {/* Left vertical bar */}
      <rect x="0" y="0" width="2" height="2" fill="#F2EFE9" />
      <rect x="0" y="2" width="2" height="2" fill="#B5B0A6" />
      <rect x="0" y="4" width="2" height="2" fill="#E06D44" />
      <rect x="0" y="6" width="2" height="2" fill="#C85A32" />
      <rect x="0" y="8" width="2" height="2" fill="#7A766E" />

      {/* Upper arm */}
      <rect x="2" y="2" width="2" height="2" fill="#B5B0A6" />
      <rect x="4" y="1" width="2" height="2" fill="#D1CEC7" />
      <rect x="6" y="0" width="3" height="2" fill="#F2EFE9" />

      {/* Waist connector */}
      <rect x="2" y="4" width="2" height="2" fill="#E06D44" />

      {/* Lower arm */}
      <rect x="2" y="6" width="2" height="2" fill="#C85A32" />
      <rect x="4" y="7" width="2" height="2" fill="#9E4627" />
      <rect x="6" y="8" width="3" height="2" fill="#7A766E" />
    </svg>
  );
}

/**
 * Mistral "M" — official mark, reproduced on a 7×5 pixel grid.
 */
const M_ROWS: { y: number; color: string; cols: number[] }[] = [
  { y: 0, color: "#FFAF01", cols: [1, 5] },
  { y: 1, color: "#FF8204", cols: [1, 2, 4, 5] },
  { y: 2, color: "#FA500F", cols: [1, 2, 3, 4, 5] },
  { y: 3, color: "#E10500", cols: [1, 3, 5] },
  { y: 4, color: "#C4001D", cols: [0, 1, 2, 4, 5, 6] },
];

function MGlyph({ size }: { size: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 7 7"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      {M_ROWS.map((row) =>
        row.cols.map((col) => (
          <rect key={`${row.y}-${col}`} x={col} y={row.y + 1} width="1" height="1" fill={row.color} />
        ))
      )}
    </svg>
  );
}

/** Sidebar rail logo */
export function PixelMLogoBox({ size = 34 }: { size?: number }) {
  return <KGlyph size={size} />;
}

/** Welcome screen heading mark */
export function PixelMBare({ width = 44 }: { width?: number }) {
  return <KGlyph size={width} />;
}

/** Inline model badge icon — Mistral M */
export function MistralInline({ size = 16 }: { size?: number }) {
  return <MGlyph size={size} />;
}

/** Full wordmark: K mark + "Kultura" */
export function KulturaWordmark({ height = 28 }: { height?: number }) {
  return (
    <div className="flex items-center gap-2.5">
      <KGlyph size={height} />
      <span
        className="editorial-display"
        style={{
          fontSize: height * 0.8,
          color: "var(--text-primary)",
        }}
      >
        Kultura
      </span>
    </div>
  );
}
