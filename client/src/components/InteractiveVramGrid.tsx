import React, { useRef, useEffect, useState, useCallback } from "react";

// ── Brand Palette (Kultura) ───────────────────────────────────────────
const BRAND = {
  idle: "#E6E4DD",       // muted base grid / warm stone
  terracotta: "#D96B43", // accent / thinking-active
  amber: "#E8A87C",      // secondary active
  slate: "#2B303A",      // deep / high-usage
} as const;

// ── Grid parameters ────────────────────────────────────────────────────
type CellSize = 22 | 24 | 26;
const DEFAULT_CELL_SIZE: CellSize = 24;
const GAP = 3;               // gap between cells
const ACTIVATION_RADIUS = 3; // hover activation radius (cells)
const CLICK_CLUSTER = 4;     // click cluster size (4x4)
const AMBIENT_INTERVAL = 800; // ms between ambient pulses
const FADE_SPEED = 0.008;    // per-frame alpha decay speed

interface UseVramGridProps {
  cols: number;
  rows: number;
  cellSize?: CellSize;
}

interface GridCell {
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  alpha: number;
  targetAlpha: number;
  isActive: boolean;
  wasClicked: boolean;
}

interface UseVramGridReturn {
  cells: GridCell[];
  gridRef: React.RefObject<HTMLCanvasElement>;
  handleMouseMove: React.MouseEventHandler<HTMLCanvasElement>;
  handleClick: React.MouseEventHandler<HTMLCanvasElement>;
}

function useVramGrid({
  cols,
  rows,
  cellSize = DEFAULT_CELL_SIZE,
}: UseVramGridProps): UseVramGridReturn {
  const canvasRef = useRef<HTMLCanvasElement>(null) as React.MutableRefObject<HTMLCanvasElement>;
  const [cells, setCells] = useState<GridCell[]>([]);

  // Initialize / re-initialize grid
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, cols * cellSize + (cols - 1) * GAP) * dpr;
    canvas.height = Math.max(1, rows * cellSize + (rows - 1) * GAP) * dpr;
    canvas.style.width = `${cols * cellSize + (cols - 1) * GAP}px`;
    canvas.style.height = `${rows * cellSize + (rows - 1) * GAP}px`;
    canvas.getContext("2d")!.scale(dpr, dpr);

    const initCells: GridCell[] = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        initCells.push({
          x: c * (cellSize + GAP),
          y: r * (cellSize + GAP),
          w: cellSize,
          h: cellSize,
          color: BRAND.idle,
          alpha: 1,
          targetAlpha: 1,
          isActive: false,
          wasClicked: false,
        });
      }
    }
    setCells(initCells);

    // Ambient pulse: 3 random cells pulse every interval
    const ambientId = setInterval(() => {
      const shuffled = [...cells].sort(() => Math.random() - 0.5);
      for (let i = 0; i < Math.min(3, shuffled.length); i++) {
        const idx = Math.floor(Math.random() * cells.length);
        setCells((prev) => {
          const next = [...prev];
          next[idx].targetAlpha = 0.55;
          next[idx].color = [BRAND.terracotta, BRAND.amber, BRAND.slate][i % 3];
          next[idx].wasClicked = true;
          return next;
        });
      }
    }, AMBIENT_INTERVAL);

    return () => clearInterval(ambientId);
  }, [cols, rows, cellSize, cells.length]);

  // Mouse move — activate nearby cells
  const handleMouseMove = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      const canvas = canvasRef.current;
      if (!canvas) return;

      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;

      const cx = Math.floor(mx / (cellSize + GAP));
      const cy = Math.floor(my / (cellSize + GAP));

      setCells((prev) =>
        prev.map((cell) => {
          const gridX = Math.floor(cell.x / (cellSize + GAP));
          const gridY = Math.floor(cell.y / (cellSize + GAP));
          const dist = Math.max(Math.abs(gridX - cx), Math.abs(gridY - cy));

          if (dist <= ACTIVATION_RADIUS && !cell.wasClicked) {
            const depth = 1 - dist / ACTIVATION_RADIUS;
            let newColor: string;
            if (depth > 0.75) newColor = BRAND.terracotta;
            else if (depth > 0.5) newColor = BRAND.amber;
            else newColor = BRAND.slate;

            return {
              ...cell,
              isActive: true,
              color: newColor,
              targetAlpha: 0.9 + depth * 0.1,
            };
          }
          if (cell.isActive) {
            return {
              ...cell,
              isActive: false,
              targetAlpha: 0.4,
              color: BRAND.idle,
            };
          }
          return cell;
        })
      );
    },
    [cellSize, cols, rows]
  );

  // Click — trigger 4x4 allocation ripple
  const handleClick = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      const canvas = canvasRef.current;
      if (!canvas) return;

      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;

      const gx = Math.floor(mx / (cellSize + GAP));
      const gy = Math.floor(my / (cellSize + GAP));

      setCells((prev) =>
        prev.map((cell) => {
          const cx = Math.floor(cell.x / (cellSize + GAP));
          const cy = Math.floor(cell.y / (cellSize + GAP));
          const dist = Math.max(Math.abs(cx - gx), Math.abs(cy - gy));

          if (dist < CLICK_CLUSTER / 2) {
            return {
              ...cell,
              wasClicked: true,
              targetAlpha: 1,
              color: BRAND.slate,
            };
          }
          return cell;
        })
      );

      // Fade click ripple out after 1.4s
      setTimeout(() => {
        setCells((prev) =>
          prev.map((cell) => ({
            ...cell,
            targetAlpha: 0.4,
            color: BRAND.idle,
            wasClicked: false,
          }))
        );
      }, 1400);
    },
    [cellSize, cols, rows]
  );

  // Animation loop — requestAnimationFrame for smooth 60fps rendering
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let animId: number;
    const animate = () => {
      animId = requestAnimationFrame(animate);

      // Update alphas toward targets, snap idle cells
      const updated = cells.map((cell) => {
        if (cell.alpha < cell.targetAlpha) {
          cell.alpha = Math.min(cell.alpha + FADE_SPEED, cell.targetAlpha);
        } else if (cell.alpha > cell.targetAlpha) {
          cell.alpha = Math.max(cell.alpha - FADE_SPEED, cell.targetAlpha);
        }
        if (!cell.isActive && Math.abs(cell.alpha - cell.targetAlpha) < 0.01) {
          cell.alpha = cell.targetAlpha;
          cell.color = BRAND.idle;
        }
        return cell;
      });

      setCells(updated);

      // Draw
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      ctx.clearRect(0, 0, canvas.width, canvas.height);

      updated.forEach((cell) => {
        ctx.globalAlpha = cell.alpha;
        ctx.fillStyle = cell.color;
        ctx.fillRect(cell.x, cell.y, cell.w, cell.h);
      });
      ctx.globalAlpha = 1;

      // Subtle grid overlay
      ctx.strokeStyle = "rgba(230,228,221,0.25)";
      ctx.lineWidth = 0.5;
      for (let i = 0; i <= cols; i++) {
        const x = i * (cellSize + GAP);
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, canvas.height);
        ctx.stroke();
      }
      for (let j = 0; j <= rows; j++) {
        const y = j * (cellSize + GAP);
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(canvas.width, y);
        ctx.stroke();
      }
      ctx.lineWidth = 1;
    };

    animate();

    return () => cancelAnimationFrame(animId);
  }, [cells]);

  return { cells, gridRef: canvasRef, handleMouseMove, handleClick };
}

/**
 * Interactive VRAM/Tensor Allocation Grid
 * - Dense square-grid rendered on HTML5 Canvas
 - Hover: activates ~2-3 cell radius cluster, shifts into terracotta/amber/slate,
   with smooth organic decay as cursor moves away.
 - Click: triggers 4x4 allocation burst that fades out.
 - Ambient: 3 random cells pulse periodically, mimicking live NVML telemetry.
 */
export function InteractiveVramGrid({
  cols = 40,
  rows = 25,
  className = "",
}: {
  cols?: number;
  rows?: number;
  className?: string;
}) {
  const {
    cells,
    gridRef,
    handleMouseMove,
    handleClick,
  } = useVramGrid({ cols, rows });

  const cellSize = 24;
  const gridWidth = cols * cellSize + (cols - 1) * 3;
  const gridHeight = rows * cellSize + (rows - 1) * 3;

  return (
    <div
      className={
        "relative w-full h-full overflow-hidden border border-black/[0.06] shadow-[0_20px_50px_rgba(0,0,0,0.06)] bg-white/5 backdrop-blur-sm select-none " +
        className
      }
      style={{ width: `${gridWidth}px`, height: `${gridHeight}px` }}
    >
      <canvas
        ref={gridRef}
        className="absolute inset-0 cursor-none"
        width={gridWidth}
        height={gridHeight}
        style={{ width: "100%", height: "100%" }}
        onMouseMove={handleMouseMove}
        onClick={handleClick}
      />
    </div>
  );
}