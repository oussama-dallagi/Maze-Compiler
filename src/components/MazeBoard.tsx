import { useMemo } from "react";
import type { Grid } from "@/lib/maze";

interface MazeBoardProps {
  grid: Grid;
  cellSize: number;
  start: [number, number];
  end: [number, number];
  pos: [number, number];
}

/**
 * Renders the maze as thin stroked walls (lines between cells),
 * matching a classic printable-maze look: white background, dark line walls.
 *
 * Conversion: the grid uses 0=path, 1=wall on an interleaved (odd-sized) grid.
 * We treat each "cell" as the path cells at odd coordinates and draw a wall
 * segment on a side wherever the neighbouring wall cell is solid.
 */
const MazeBoard = ({ grid, cellSize, start, end, pos }: MazeBoardProps) => {
  const W = grid[0].length;
  const H = grid.length;

  // Logical cell grid (odd coords -> path cells).
  const cellsX = (W - 1) / 2;
  const cellsY = (H - 1) / 2;

  const width = cellsX * cellSize;
  const height = cellsY * cellSize;
  const stroke = Math.max(2, Math.round(cellSize * 0.12));

  // Build wall line segments by inspecting the wall cells between path cells.
  const segments = useMemo(() => {
    const segs: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];

    for (let cy = 0; cy < cellsY; cy++) {
      for (let cx = 0; cx < cellsX; cx++) {
        const gx = cx * 2 + 1;
        const gy = cy * 2 + 1;
        const px = cx * cellSize;
        const py = cy * cellSize;

        // Top wall
        if (gy - 1 >= 0 && grid[gy - 1][gx] === 1) {
          segs.push({ x1: px, y1: py, x2: px + cellSize, y2: py });
        }
        // Bottom wall
        if (gy + 1 < H && grid[gy + 1][gx] === 1) {
          segs.push({ x1: px, y1: py + cellSize, x2: px + cellSize, y2: py + cellSize });
        }
        // Left wall
        if (gx - 1 >= 0 && grid[gy][gx - 1] === 1) {
          segs.push({ x1: px, y1: py, x2: px, y2: py + cellSize });
        }
        // Right wall
        if (gx + 1 < W && grid[gy][gx + 1] === 1) {
          segs.push({ x1: px + cellSize, y1: py, x2: px + cellSize, y2: py + cellSize });
        }
      }
    }
    return segs;
  }, [grid, cellSize, cellsX, cellsY, W, H]);

  // Convert grid coords (odd path cells) to logical cell coords.
  const toCell = (gx: number, gy: number): [number, number] => [
    (gx - 1) / 2,
    (gy - 1) / 2,
  ];
  const [scx, scy] = toCell(start[0], start[1]);
  const [ecx, ecy] = toCell(end[0], end[1]);
  const [pcx, pcy] = toCell(pos[0], pos[1]);

  const markerSize = cellSize * 0.6;
  const markerOffset = (cellSize - markerSize) / 2;

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="block"
      style={{ background: "hsl(var(--maze-bg))" }}
    >
      {/* Start marker */}
      <rect
        x={scx * cellSize + markerOffset}
        y={scy * cellSize + markerOffset}
        width={markerSize}
        height={markerSize}
        rx={markerSize * 0.2}
        fill="hsl(var(--start))"
      />

      {/* End marker */}
      <rect
        x={ecx * cellSize + markerOffset}
        y={ecy * cellSize + markerOffset}
        width={markerSize}
        height={markerSize}
        rx={markerSize * 0.2}
        fill="hsl(var(--end))"
        className="animate-pulse-glow-flat"
      />

      {/* Walls */}
      <g
        stroke="hsl(var(--maze-wall))"
        strokeWidth={stroke}
        strokeLinecap="square"
      >
        {segments.map((s, i) => (
          <line key={i} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} />
        ))}
      </g>

      {/* Player */}
      <circle
        cx={pcx * cellSize + cellSize / 2}
        cy={pcy * cellSize + cellSize / 2}
        r={cellSize * 0.32}
        fill="hsl(var(--player))"
        style={{ transition: "var(--transition-smooth)" }}
      />
    </svg>
  );
};

export default MazeBoard;
