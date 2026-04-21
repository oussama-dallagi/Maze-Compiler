import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { generateMaze, endOf, START, type Grid } from "@/lib/maze";
import { compile, type Diagnostic, type TurtleStep } from "@/lib/turtle-lang";
import MazeBoard from "./MazeBoard";
import CodeEditor from "./CodeEditor";
import { Play, RotateCcw, SkipForward, Square, Trophy } from "lucide-react";

const DIFFICULTIES = {
  easy: { cols: 11, rows: 11, label: "Facile" },
  medium: { cols: 17, rows: 17, label: "Moyen" },
  hard: { cols: 25, rows: 21, label: "Difficile" },
} as const;
type Difficulty = keyof typeof DIFFICULTIES;

const DEFAULT_CODE = `// Déplace la tortue avec du code !
// forward / back <distance>   right / left <angle>
// repeat <n> { ... }           if a > b { ... } else { ... }
// let x = 1                    x = x + 1

let pas = 1
repeat 4 {
  forward pas
  right 90
}
forward 2`;

const STEP_DELAY = 220; // ms

const MazeGame = () => {
  const [difficulty, setDifficulty] = useState<Difficulty>("medium");
  const [grid, setGrid] = useState<Grid>(() =>
    generateMaze(DIFFICULTIES.medium.cols, DIFFICULTIES.medium.rows)
  );
  const [code, setCode] = useState(DEFAULT_CODE);
  const [diagnostics, setDiagnostics] = useState<Diagnostic[]>([]);
  const [steps, setSteps] = useState<TurtleStep[]>([]);
  const [stepIdx, setStepIdx] = useState(0);
  const [running, setRunning] = useState(false);
  const [won, setWon] = useState(false);

  // Tortue : position en cellules logiques, angle en degrés (0 = nord).
  const startCell: [number, number] = useMemo(() => [0, 0], []);
  const [tx, setTx] = useState(0);
  const [ty, setTy] = useState(0);
  const [angle, setAngle] = useState(0);
  const [trail, setTrail] = useState<Array<{ x: number; y: number }>>([
    { x: 0, y: 0 },
  ]);

  const end = useMemo(() => endOf(grid), [grid]);
  const endCell: [number, number] = [(end[0] - 1) / 2, (end[1] - 1) / 2];
  const cellsX = (grid[0].length - 1) / 2;
  const cellsY = (grid.length - 1) / 2;

  // Taille de cellule responsive.
  const [viewport, setViewport] = useState(
    typeof window !== "undefined" ? window.innerWidth : 1024
  );
  useEffect(() => {
    const onR = () => setViewport(window.innerWidth);
    window.addEventListener("resize", onR);
    return () => window.removeEventListener("resize", onR);
  }, []);
  const cellSize = useMemo(() => {
    const maxW = Math.min(560, viewport - 48);
    return Math.max(14, Math.floor(maxW / cellsX));
  }, [viewport, cellsX]);

  const resetTurtle = useCallback(() => {
    setTx(startCell[0]);
    setTy(startCell[1]);
    setAngle(0);
    setTrail([{ x: startCell[0], y: startCell[1] }]);
    setStepIdx(0);
    setRunning(false);
    setWon(false);
  }, [startCell]);

  const newMaze = useCallback(
    (diff: Difficulty = difficulty) => {
      const { cols, rows } = DIFFICULTIES[diff];
      setGrid(generateMaze(cols, rows));
      resetTurtle();
    },
    [difficulty, resetTurtle]
  );

  // Compile à chaque modif du code (debounced via state).
  useEffect(() => {
    const t = setTimeout(() => {
      const r = compile(code);
      setDiagnostics(r.diagnostics);
      setSteps(r.ok ? r.steps : []);
    }, 200);
    return () => clearTimeout(t);
  }, [code]);

  // Applique un step à la tortue.
  const applyStep = useCallback(
    (i: number) => {
      const s = steps[i];
      if (!s) return;
      if (s.kind === "turn") {
        setAngle((a) => a + s.deg);
      } else {
        setTx((x) => {
          setTy((y) => {
            const nx = x + s.dx;
            const ny = y + s.dy;
            setTrail((tr) => [...tr, { x: nx, y: ny }]);
            // Test d'arrivée : tortue dans la cellule de fin.
            if (
              Math.round(nx) === endCell[0] &&
              Math.round(ny) === endCell[1]
            ) {
              setWon(true);
            }
            return ny;
          });
          return x + s.dx;
        });
      }
    },
    [steps, endCell]
  );

  // Exécution animée.
  const timerRef = useRef<number | null>(null);
  useEffect(() => {
    if (!running) return;
    if (stepIdx >= steps.length) {
      setRunning(false);
      return;
    }
    timerRef.current = window.setTimeout(() => {
      applyStep(stepIdx);
      setStepIdx((i) => i + 1);
    }, STEP_DELAY);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [running, stepIdx, steps, applyStep]);

  const handleRun = () => {
    if (diagnostics.length || !steps.length) return;
    resetTurtle();
    // léger délai pour laisser reset s'appliquer
    setTimeout(() => setRunning(true), 30);
  };

  const handleStep = () => {
    if (diagnostics.length || !steps.length) return;
    if (stepIdx >= steps.length) {
      resetTurtle();
      return;
    }
    applyStep(stepIdx);
    setStepIdx((i) => i + 1);
  };

  const handleStop = () => setRunning(false);

  const phaseLabel = (p: Diagnostic["phase"]) =>
    ({
      lexical: "Lexical",
      syntax: "Syntaxe",
      semantic: "Sémantique",
      runtime: "Exécution",
    }[p]);

  const phaseColor = (p: Diagnostic["phase"]) =>
    ({
      lexical: "bg-accent text-accent-foreground",
      syntax: "bg-destructive text-destructive-foreground",
      semantic: "bg-primary text-primary-foreground",
      runtime: "bg-muted text-muted-foreground",
    }[p]);

  return (
    <div className="min-h-screen px-4 py-6 flex flex-col items-center gap-6">
      <header className="text-center space-y-1">
        <h1 className="text-3xl md:text-4xl font-bold text-gradient tracking-tight">
          Logo Maze Compiler
        </h1>
        <p className="text-muted-foreground text-sm">
          Programmez la tortue pour atteindre la sortie. Analyses lexicale,
          syntaxique et sémantique en direct.
        </p>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 w-full max-w-6xl">
        {/* Colonne éditeur */}
        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-muted-foreground">
              Programme
            </h2>
            <div className="flex gap-2">
              <Button
                size="sm"
                onClick={handleRun}
                disabled={!!diagnostics.length || running}
                className="gap-1"
              >
                <Play className="w-4 h-4" /> Run
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={handleStep}
                disabled={!!diagnostics.length || running}
                className="gap-1"
              >
                <SkipForward className="w-4 h-4" /> Step
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={handleStop}
                disabled={!running}
                className="gap-1"
              >
                <Square className="w-4 h-4" /> Stop
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={resetTurtle}
                className="gap-1"
              >
                <RotateCcw className="w-4 h-4" /> Reset
              </Button>
            </div>
          </div>

          <CodeEditor
            value={code}
            onChange={setCode}
            diagnostics={diagnostics}
          />

          {/* Console */}
          <div className="rounded-lg border border-border bg-card p-3 text-xs font-mono max-h-40 overflow-auto">
            {diagnostics.length === 0 ? (
              <div className="text-success">
                ✓ Aucune erreur — {steps.length} instruction(s) compilée(s).
              </div>
            ) : (
              <ul className="space-y-1">
                {diagnostics.map((d, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${phaseColor(
                        d.phase
                      )}`}
                    >
                      {phaseLabel(d.phase)}
                    </span>
                    <span className="text-muted-foreground">
                      L{d.line}:C{d.col}
                    </span>
                    <span className="text-foreground">{d.message}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Aide syntaxe */}
          <details className="text-xs text-muted-foreground bg-card border border-border rounded-lg p-3">
            <summary className="cursor-pointer font-semibold text-foreground">
              Référence du langage
            </summary>
            <pre className="mt-2 whitespace-pre-wrap leading-relaxed">{`forward <n>     // avance de n cases
back <n>        // recule de n cases
right <deg>     // tourne à droite
left <deg>      // tourne à gauche
let x = expr    // déclare une variable
x = expr        // assigne
repeat <n> { ... }
if expr CMP expr { ... } else { ... }
// CMP : < > <= >= == !=
// Expressions : + - * /  ( )`}</pre>
          </details>
        </section>

        {/* Colonne labyrinthe */}
        <section className="flex flex-col gap-3 items-center">
          <div className="flex items-center gap-3 flex-wrap justify-center">
            <div className="flex gap-1 p-1 rounded-lg bg-card border border-border">
              {(Object.keys(DIFFICULTIES) as Difficulty[]).map((d) => (
                <button
                  key={d}
                  onClick={() => {
                    setDifficulty(d);
                    newMaze(d);
                  }}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                    difficulty === d
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {DIFFICULTIES[d].label}
                </button>
              ))}
            </div>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => newMaze()}
              className="gap-1"
            >
              <RotateCcw className="w-4 h-4" /> Nouveau labyrinthe
            </Button>
            <div className="px-3 py-1.5 rounded-lg bg-card border border-border text-xs">
              <span className="text-muted-foreground">Étape </span>
              <span className="font-mono font-bold text-primary">
                {stepIdx}/{steps.length}
              </span>
            </div>
          </div>

          <div className="relative rounded-2xl p-3 bg-card border border-border shadow-card">
            <MazeBoard
              grid={grid}
              cellSize={cellSize}
              start={START}
              end={end}
              turtleX={tx}
              turtleY={ty}
              turtleAngle={angle}
              trail={trail}
            />
            {won && (
              <div className="absolute inset-0 flex items-center justify-center backdrop-blur-sm bg-background/70 rounded-2xl">
                <div className="text-center space-y-3 animate-win-pop">
                  <Trophy className="w-12 h-12 mx-auto text-primary" />
                  <h2 className="text-2xl font-bold text-gradient">
                    Sortie atteinte !
                  </h2>
                  <Button onClick={resetTurtle} className="gap-2">
                    <RotateCcw className="w-4 h-4" /> Recommencer
                  </Button>
                </div>
              </div>
            )}
          </div>

          <p className="text-xs text-muted-foreground text-center max-w-sm">
            Sortie en {cellsX - 1},{cellsY - 1}. La tortue commence en (0,0)
            tournée vers le haut. Les murs ne bloquent pas le mouvement (mode
            tortue libre).
          </p>
        </section>
      </div>
    </div>
  );
};

export default MazeGame;
