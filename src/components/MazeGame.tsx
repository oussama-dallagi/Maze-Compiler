import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { generateMaze, endOf, START, type Grid } from "@/lib/maze";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, RotateCcw, Trophy } from "lucide-react";

const DIFFICULTIES = {
  easy: { cols: 11, rows: 11, label: "Easy" },
  medium: { cols: 17, rows: 17, label: "Medium" },
  hard: { cols: 25, rows: 21, label: "Hard" },
} as const;

type Difficulty = keyof typeof DIFFICULTIES;

const MazeGame = () => {
  const [difficulty, setDifficulty] = useState<Difficulty>("medium");
  const [grid, setGrid] = useState<Grid>(() =>
    generateMaze(DIFFICULTIES.medium.cols, DIFFICULTIES.medium.rows)
  );
  const [pos, setPos] = useState<[number, number]>(START);
  const [moves, setMoves] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [won, setWon] = useState(false);
  const boardRef = useRef<HTMLDivElement>(null);

  const end = useMemo(() => endOf(grid), [grid]);

  // Timer
  useEffect(() => {
    if (won) return;
    const id = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [won]);

  const reset = useCallback(
    (diff: Difficulty = difficulty) => {
      const { cols, rows } = DIFFICULTIES[diff];
      setGrid(generateMaze(cols, rows));
      setPos(START);
      setMoves(0);
      setSeconds(0);
      setWon(false);
    },
    [difficulty]
  );

  const move = useCallback(
    (dx: number, dy: number) => {
      if (won) return;
      setPos(([x, y]) => {
        const nx = x + dx;
        const ny = y + dy;
        if (
          ny < 0 ||
          nx < 0 ||
          ny >= grid.length ||
          nx >= grid[0].length ||
          grid[ny][nx] === 1
        ) {
          return [x, y];
        }
        setMoves((m) => m + 1);
        if (nx === end[0] && ny === end[1]) {
          setWon(true);
        }
        return [nx, ny];
      });
    },
    [grid, end, won]
  );

  // Keyboard controls
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const key = e.key;
      if (
        ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "w", "a", "s", "d", "W", "A", "S", "D"].includes(
          key
        )
      ) {
        e.preventDefault();
      }
      if (key === "ArrowUp" || key === "w" || key === "W") move(0, -1);
      else if (key === "ArrowDown" || key === "s" || key === "S") move(0, 1);
      else if (key === "ArrowLeft" || key === "a" || key === "A") move(-1, 0);
      else if (key === "ArrowRight" || key === "d" || key === "D") move(1, 0);
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [move]);

  const cols = grid[0].length;
  const rows = grid.length;

  // Cell size adapts to viewport
  const cellSize = useMemo(() => {
    const maxBoard = Math.min(640, typeof window !== "undefined" ? window.innerWidth - 48 : 640);
    return Math.floor(maxBoard / cols);
  }, [cols]);

  const formatTime = (s: number) => {
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${m}:${r.toString().padStart(2, "0")}`;
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4 py-8 gap-6">
      <header className="text-center space-y-2">
        <h1 className="text-4xl md:text-5xl font-bold text-gradient tracking-tight">
          Maze Quest
        </h1>
        <p className="text-muted-foreground text-sm md:text-base">
          Guide the glowing hero from the green start to the red exit.
        </p>
      </header>

      {/* Stats */}
      <div className="flex items-center gap-3 flex-wrap justify-center">
        <div className="px-4 py-2 rounded-lg bg-card border border-border shadow-card">
          <span className="text-xs text-muted-foreground block">Moves</span>
          <span className="font-mono font-bold text-lg text-primary">{moves}</span>
        </div>
        <div className="px-4 py-2 rounded-lg bg-card border border-border shadow-card">
          <span className="text-xs text-muted-foreground block">Time</span>
          <span className="font-mono font-bold text-lg text-primary">{formatTime(seconds)}</span>
        </div>
        <div className="flex gap-1 p-1 rounded-lg bg-card border border-border shadow-card">
          {(Object.keys(DIFFICULTIES) as Difficulty[]).map((d) => (
            <button
              key={d}
              onClick={() => {
                setDifficulty(d);
                reset(d);
              }}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-smooth ${
                difficulty === d
                  ? "bg-primary text-primary-foreground shadow-glow"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {DIFFICULTIES[d].label}
            </button>
          ))}
        </div>
        <Button onClick={() => reset()} variant="secondary" size="sm" className="gap-2">
          <RotateCcw className="w-4 h-4" /> New Maze
        </Button>
      </div>

      {/* Board */}
      <div
        ref={boardRef}
        className="relative rounded-2xl p-3 bg-card border border-border shadow-card"
      >
        <div
          className="relative"
          style={{
            width: cols * cellSize,
            height: rows * cellSize,
          }}
        >
          {/* Maze cells */}
          <div
            className="grid"
            style={{
              gridTemplateColumns: `repeat(${cols}, ${cellSize}px)`,
              gridTemplateRows: `repeat(${rows}, ${cellSize}px)`,
            }}
          >
            {grid.map((row, y) =>
              row.map((cell, x) => {
                const isWall = cell === 1;
                return (
                  <div
                    key={`${x}-${y}`}
                    style={{
                      width: cellSize,
                      height: cellSize,
                      background: isWall
                        ? "hsl(var(--wall))"
                        : "hsl(var(--path))",
                      boxShadow: isWall
                        ? `inset 0 1px 0 hsl(var(--wall-edge)), inset 0 -1px 0 hsl(230 40% 16%)`
                        : "none",
                    }}
                  />
                );
              })
            )}
          </div>

          {/* Start marker */}
          <div
            className="absolute rounded-md flex items-center justify-center"
            style={{
              left: START[0] * cellSize + cellSize * 0.15,
              top: START[1] * cellSize + cellSize * 0.15,
              width: cellSize * 0.7,
              height: cellSize * 0.7,
              background: "var(--gradient-start)",
              boxShadow: "0 0 10px hsl(var(--start) / 0.6)",
            }}
          />

          {/* End marker */}
          <div
            className="absolute rounded-md flex items-center justify-center animate-pulse-glow"
            style={{
              left: end[0] * cellSize + cellSize * 0.15,
              top: end[1] * cellSize + cellSize * 0.15,
              width: cellSize * 0.7,
              height: cellSize * 0.7,
              background: "var(--gradient-end)",
            }}
          />

          {/* Player */}
          <div
            className="absolute rounded-full shadow-player"
            style={{
              left: pos[0] * cellSize + cellSize * 0.18,
              top: pos[1] * cellSize + cellSize * 0.18,
              width: cellSize * 0.64,
              height: cellSize * 0.64,
              background: "var(--gradient-player)",
              transition: "var(--transition-smooth)",
              zIndex: 2,
            }}
          >
            {/* Eyes for character */}
            <div
              className="absolute rounded-full bg-foreground"
              style={{
                width: cellSize * 0.1,
                height: cellSize * 0.1,
                top: "30%",
                left: "25%",
              }}
            />
            <div
              className="absolute rounded-full bg-foreground"
              style={{
                width: cellSize * 0.1,
                height: cellSize * 0.1,
                top: "30%",
                right: "25%",
              }}
            />
          </div>

          {/* Win overlay */}
          {won && (
            <div className="absolute inset-0 flex items-center justify-center backdrop-blur-sm bg-background/60 rounded-lg z-10">
              <div className="text-center space-y-3 animate-win-pop">
                <Trophy className="w-16 h-16 mx-auto text-primary" />
                <h2 className="text-3xl font-bold text-gradient">You Win!</h2>
                <p className="text-muted-foreground">
                  {moves} moves · {formatTime(seconds)}
                </p>
                <Button onClick={() => reset()} className="gap-2">
                  <RotateCcw className="w-4 h-4" /> Play Again
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Mobile/touch controls */}
      <div className="grid grid-cols-3 gap-2 w-44 md:hidden">
        <div />
        <Button variant="secondary" size="icon" onClick={() => move(0, -1)}>
          <ArrowUp />
        </Button>
        <div />
        <Button variant="secondary" size="icon" onClick={() => move(-1, 0)}>
          <ArrowLeft />
        </Button>
        <Button variant="secondary" size="icon" onClick={() => move(0, 1)}>
          <ArrowDown />
        </Button>
        <Button variant="secondary" size="icon" onClick={() => move(1, 0)}>
          <ArrowRight />
        </Button>
      </div>

      <p className="text-xs text-muted-foreground text-center">
        Use <kbd className="px-1.5 py-0.5 rounded bg-secondary">Arrow keys</kbd> or{" "}
        <kbd className="px-1.5 py-0.5 rounded bg-secondary">WASD</kbd> to move
      </p>
    </div>
  );
};

export default MazeGame;
