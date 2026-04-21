import { useMemo } from "react";
import type { Grid } from "@/lib/maze";

interface MazeBoardProps {
  grid: Grid;
  cellSize: number;
  start: [number, number];
  end: [number, number];
  /** Position du héros en coordonnées de cellules (peut être fractionnaire). */
  turtleX: number;
  turtleY: number;
  /** Angle en degrés, 0 = vers le haut. */
  turtleAngle: number;
  /** Trace dessinée par la tortue (en coords cellules). */
  trail?: Array<{ x: number; y: number }>;
}

/**
 * Rendu type labyrinthe imprimable + tortue libre (position et angle continus).
 */
const MazeBoard = ({
  grid,
  cellSize,
  start,
  end,
  turtleX,
  turtleY,
  turtleAngle,
  trail = [],
}: MazeBoardProps) => {
  const W = grid[0].length;
  const H = grid.length;

  const cellsX = (W - 1) / 2;
  const cellsY = (H - 1) / 2;

  const width = cellsX * cellSize;
  const height = cellsY * cellSize;
  const stroke = Math.max(2, Math.round(cellSize * 0.12));

  const segments = useMemo(() => {
    const segs: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
    for (let cy = 0; cy < cellsY; cy++) {
      for (let cx = 0; cx < cellsX; cx++) {
        const gx = cx * 2 + 1;
        const gy = cy * 2 + 1;
        const px = cx * cellSize;
        const py = cy * cellSize;

        if (gy - 1 >= 0 && grid[gy - 1][gx] === 1)
          segs.push({ x1: px, y1: py, x2: px + cellSize, y2: py });
        if (gy + 1 < H && grid[gy + 1][gx] === 1)
          segs.push({
            x1: px,
            y1: py + cellSize,
            x2: px + cellSize,
            y2: py + cellSize,
          });
        if (gx - 1 >= 0 && grid[gy][gx - 1] === 1)
          segs.push({ x1: px, y1: py, x2: px, y2: py + cellSize });
        if (gx + 1 < W && grid[gy][gx + 1] === 1)
          segs.push({
            x1: px + cellSize,
            y1: py,
            x2: px + cellSize,
            y2: py + cellSize,
          });
      }
    }
    return segs;
  }, [grid, cellSize, cellsX, cellsY, W, H]);

  const toCell = (gx: number, gy: number): [number, number] => [
    (gx - 1) / 2,
    (gy - 1) / 2,
  ];
  const [scx, scy] = toCell(start[0], start[1]);
  const [ecx, ecy] = toCell(end[0], end[1]);

  const markerSize = cellSize * 0.6;
  const markerOffset = (cellSize - markerSize) / 2;

  const turtlePxX = turtleX * cellSize + cellSize / 2;
  const turtlePxY = turtleY * cellSize + cellSize / 2;
  const r = cellSize * 0.32;

  const trailPath = trail
    .map(
      (p, i) =>
        `${i === 0 ? "M" : "L"} ${p.x * cellSize + cellSize / 2} ${
          p.y * cellSize + cellSize / 2
        }`
    )
    .join(" ");

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="block"
      style={{ background: "hsl(var(--maze-bg))" }}
    >
      <rect
        x={scx * cellSize + markerOffset}
        y={scy * cellSize + markerOffset}
        width={markerSize}
        height={markerSize}
        rx={markerSize * 0.2}
        fill="hsl(var(--start))"
      />
      <rect
        x={ecx * cellSize + markerOffset}
        y={ecy * cellSize + markerOffset}
        width={markerSize}
        height={markerSize}
        rx={markerSize * 0.2}
        fill="hsl(var(--end))"
        className="animate-pulse-glow-flat"
      />

      <g
        stroke="hsl(var(--maze-wall))"
        strokeWidth={stroke}
        strokeLinecap="square"
      >
        {segments.map((s, i) => (
          <line key={i} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} />
        ))}
      </g>

      {trail.length > 1 && (
        <path
          d={trailPath}
          stroke="hsl(var(--accent))"
          strokeWidth={Math.max(2, cellSize * 0.08)}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
          opacity={0.7}
        />
      )}

      {/* Tortue : disque + indicateur de direction */}
      <g
        style={{
          transform: `translate(${turtlePxX}px, ${turtlePxY}px) rotate(${turtleAngle}deg)`,
          transition: "transform 0.18s linear",
        }}
      >
        <circle r={r} fill="hsl(var(--player))" />
        <polygon
          points={`0,${-r * 0.9} ${r * 0.45},${r * 0.2} ${-r * 0.45},${r * 0.2}`}
          fill="hsl(var(--primary-foreground))"
          opacity={0.85}
        />
      </g>
    </svg>
  );
};

export default MazeBoard;
