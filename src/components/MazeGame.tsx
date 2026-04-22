import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { generateMaze, endOf, START, type Grid } from "@/lib/maze";
import { compile, type Diagnostic, type TurtleStep } from "@/compiler";
import MazeBoard, { type TrailSegment } from "./MazeBoard";
import CodeEditor from "./CodeEditor";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Play, RotateCcw, SkipForward, Square, Trophy } from "lucide-react";

const DIFFICULTIES = {
  easy: { cols: 11, rows: 11, label: "Facile" },
  medium: { cols: 17, rows: 17, label: "Moyen" },
  hard: { cols: 25, rows: 21, label: "Difficile" },
} as const;
type Difficulty = keyof typeof DIFFICULTIES;

const DEFAULT_CODE = `// Pilote la tortue ! Syntaxe stricte : (args) et ; obligatoires.
// forward(N); back(N); right(deg); left(deg);
// repeat(N) { ... }   if(a > b) { ... } else { ... }
// let x = 1;          color("L", "#ff0000");  color("P", "#00ff00");
// width(3);  speed(6);  penup();  pendown();  clear();  goto(x, y);
// tab(2) = { { forward(1); right(90); }, { forward(2); left(90); } };
// tab(1);  // exécute la 1ère séquence

speed(6);
let pas = 1;
repeat(4) {
  forward(pas);
  right(90);
}
forward(2);`;

const STEP_DELAY = 220;
const SAMPLE = 0.05; // pas d'échantillonnage pour la détection de mur

/**
 * Vérifie si la tortue peut passer d'un point (x,y) à (x+dx,y+dy) sans
 * franchir de mur. Retourne la position maximale atteinte (juste avant le mur)
 * et un booléen indiquant s'il y a eu collision.
 *
 * Convention grille : path-cells aux coords (2*cx+1, 2*cy+1). Les murs entre
 * deux path-cells voisines sont à mi-chemin.
 */
function traceMove(
  grid: Grid,
  x: number,
  y: number,
  dx: number,
  dy: number
): { x: number; y: number; blocked: boolean } {
  const dist = Math.hypot(dx, dy);
  if (dist === 0) return { x, y, blocked: false };
  const steps = Math.max(1, Math.ceil(dist / SAMPLE));
  const ux = dx / steps;
  const uy = dy / steps;

  let cx = x;
  let cy = y;
  // cellule logique courante
  const cellOf = (px: number, py: number): [number, number] => [
    Math.round(px),
    Math.round(py),
  ];
  let [lcx, lcy] = cellOf(cx, cy);

  for (let i = 0; i < steps; i++) {
    const nx = cx + ux;
    const ny = cy + uy;
    const [ncx, ncy] = cellOf(nx, ny);
    if (ncx !== lcx || ncy !== lcy) {
      // On essaie de changer de cellule. Vérifier le mur entre (lcx,lcy) et (ncx,ncy).
      // Refuser les diagonales : on ne peut traverser qu'une face à la fois.
      if (ncx !== lcx && ncy !== lcy) {
        return { x: cx, y: cy, blocked: true };
      }
      // Coordonnées dans la grille interleavée
      const gx1 = lcx * 2 + 1;
      const gy1 = lcy * 2 + 1;
      const gx2 = ncx * 2 + 1;
      const gy2 = ncy * 2 + 1;
      const wx = (gx1 + gx2) / 2;
      const wy = (gy1 + gy2) / 2;
      // Hors grille = mur
      if (
        wy < 0 ||
        wx < 0 ||
        wy >= grid.length ||
        wx >= grid[0].length ||
        grid[wy][wx] === 1
      ) {
        return { x: cx, y: cy, blocked: true };
      }
      lcx = ncx;
      lcy = ncy;
    }
    cx = nx;
    cy = ny;
  }
  return { x: cx, y: cy, blocked: false };
}

const MazeGame = () => {
  const [difficulty, setDifficulty] = useState<Difficulty>("medium");
  const [grid, setGrid] = useState<Grid>(() =>
    generateMaze(DIFFICULTIES.medium.cols, DIFFICULTIES.medium.rows)
  );
  const [code, setCode] = useState(DEFAULT_CODE);
  const [diagnostics, setDiagnostics] = useState<Diagnostic[]>([]);
  const [runtimeErrors, setRuntimeErrors] = useState<Diagnostic[]>([]);
  const [steps, setSteps] = useState<TurtleStep[]>([]);
  const [stepIdx, setStepIdx] = useState(0);
  const [running, setRunning] = useState(false);
  const [won, setWon] = useState(false);
  const [autoRestart, setAutoRestart] = useState(true);
  const [jumpTo, setJumpTo] = useState<
    { line: number; col: number; length?: number; nonce: number } | null
  >(null);

  const startCell: [number, number] = useMemo(() => [0, 0], []);
  const [tx, setTx] = useState(0);
  const [ty, setTy] = useState(0);
  const [angle, setAngle] = useState(0);
  const [trail, setTrail] = useState<TrailSegment[]>([]);

  // État courant de la "plume" (mis à jour par les steps color/width/pen/speed).
  const penRef = useRef(true);
  const colorRef = useRef("hsl(var(--accent))");
  const widthRef = useRef(0);
  const speedRef = useRef(STEP_DELAY);
  const [turtleColor, setTurtleColor] = useState<string>("hsl(var(--player))");

  const end = useMemo(() => endOf(grid), [grid]);
  const endCell: [number, number] = [(end[0] - 1) / 2, (end[1] - 1) / 2];
  const cellsX = (grid[0].length - 1) / 2;
  const cellsY = (grid.length - 1) / 2;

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
    setTrail([]);
    setStepIdx(0);
    setRunning(false);
    setWon(false);
    setRuntimeErrors([]);
    penRef.current = true;
    colorRef.current = "hsl(var(--accent))";
    widthRef.current = 0;
    speedRef.current = STEP_DELAY;
    setTurtleColor("hsl(var(--player))");
  }, [startCell]);

  const newMaze = useCallback(
    (diff: Difficulty = difficulty) => {
      const { cols, rows } = DIFFICULTIES[diff];
      setGrid(generateMaze(cols, rows));
      resetTurtle();
    },
    [difficulty, resetTurtle]
  );

  // Compile en continu (debounced).
  useEffect(() => {
    const t = setTimeout(() => {
      const r = compile(code);
      setDiagnostics(r.diagnostics);
      setSteps(r.ok ? r.steps : []);
    }, 200);
    return () => clearTimeout(t);
  }, [code]);

  // Auto-restart : après victoire, attend puis génère nouveau labyrinthe.
  useEffect(() => {
    if (!won || !autoRestart) return;
    const t = setTimeout(() => {
      newMaze();
    }, 1800);
    return () => clearTimeout(t);
  }, [won, autoRestart, newMaze]);

  // Refs pour lire la position courante depuis applyStep sans dépendre des state.
  const txRef = useRef(0);
  const tyRef = useRef(0);
  useEffect(() => {
    txRef.current = tx;
  }, [tx]);
  useEffect(() => {
    tyRef.current = ty;
  }, [ty]);

  // Trace un segment si la plume est baissée.
  const pushTrail = useCallback(
    (x1: number, y1: number, x2: number, y2: number) => {
      if (!penRef.current) return;
      if (x1 === x2 && y1 === y2) return;
      setTrail((tr) => [
        ...tr,
        {
          x1,
          y1,
          x2,
          y2,
          color: colorRef.current,
          width: widthRef.current,
        },
      ]);
    },
    []
  );

  // Applique un step. Retourne false si bloqué par un mur.
  const applyStep = useCallback(
    (i: number): boolean => {
      const s = steps[i];
      if (!s) return false;

      switch (s.kind) {
        case "turn":
          setAngle((a) => a + s.deg);
          return true;
        case "pen":
          penRef.current = s.down;
          return true;
        case "color":
          if (s.target === "P") {
            setTurtleColor(s.color);
          } else {
            colorRef.current = s.color;
          }
          return true;
        case "width":
          widthRef.current = s.width;
          return true;
        case "speed":
          // 1 (lent) .. 10 (rapide) -> 540..40 ms
          speedRef.current = Math.max(40, 600 - s.speed * 60);
          return true;
        case "clear":
          setTrail([]);
          return true;
        case "goto": {
          const x0 = txRef.current;
          const y0 = tyRef.current;
          txRef.current = s.x;
          tyRef.current = s.y;
          setTx(s.x);
          setTy(s.y);
          pushTrail(x0, y0, s.x, s.y);
          if (
            Math.round(s.x) === endCell[0] &&
            Math.round(s.y) === endCell[1]
          ) {
            setWon(true);
            setRunning(false);
          }
          return true;
        }
        case "move": {
          const x0 = txRef.current;
          const y0 = tyRef.current;
          const res = traceMove(grid, x0, y0, s.dx, s.dy);
          txRef.current = res.x;
          tyRef.current = res.y;
          setTx(res.x);
          setTy(res.y);
          pushTrail(x0, y0, res.x, res.y);
          if (res.blocked) {
            setRuntimeErrors((e) => [
              ...e,
              {
                phase: "runtime",
                message:
                  "🧱 Wall! La tortue ne peut pas avancer — tournez avant d'avancer.",
                line: s.line,
                col: 1,
              },
            ]);
            setRunning(false);
            return false;
          }
          if (
            Math.round(res.x) === endCell[0] &&
            Math.round(res.y) === endCell[1]
          ) {
            setWon(true);
            setRunning(false);
          }
          return true;
        }
      }
    },
    [steps, grid, endCell, pushTrail]
  );

  // Boucle d'exécution animée.
  const timerRef = useRef<number | null>(null);
  useEffect(() => {
    if (!running) return;
    if (stepIdx >= steps.length) {
      setRunning(false);
      return;
    }
    timerRef.current = window.setTimeout(() => {
      const ok = applyStep(stepIdx);
      if (ok) setStepIdx((i) => i + 1);
    }, speedRef.current);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [running, stepIdx, steps, applyStep]);

  const handleRun = () => {
    if (diagnostics.length || !steps.length) return;
    resetTurtle();
    setTimeout(() => setRunning(true), 30);
  };
  const handleStep = () => {
    if (diagnostics.length || !steps.length) return;
    if (stepIdx >= steps.length) {
      resetTurtle();
      return;
    }
    const ok = applyStep(stepIdx);
    if (ok) setStepIdx((i) => i + 1);
  };
  const handleStop = () => setRunning(false);

  const allDiagnostics = [...diagnostics, ...runtimeErrors];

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

  const handleDiagClick = (d: Diagnostic) => {
    setJumpTo({
      line: d.line,
      col: d.col,
      length: d.length,
      nonce: Date.now(),
    });
  };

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
        {/* Éditeur */}
        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h2 className="text-sm font-semibold text-muted-foreground">
              Programme
            </h2>
            <div className="flex gap-2 flex-wrap">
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
            diagnostics={allDiagnostics}
            jumpTo={jumpTo}
          />

          {/* Console diagnostics */}
          <div className="rounded-lg border border-border bg-card p-3 text-xs font-mono max-h-44 overflow-auto">
            {allDiagnostics.length === 0 ? (
              <div className="text-success">
                ✓ Aucune erreur — {steps.length} instruction(s) compilée(s).
              </div>
            ) : (
              <ul className="space-y-1">
                {allDiagnostics.map((d, i) => (
                  <li key={i}>
                    <button
                      onClick={() => handleDiagClick(d)}
                      className="w-full text-left flex items-start gap-2 hover:bg-secondary/50 rounded px-1 py-0.5 transition-colors"
                    >
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0 ${phaseColor(
                          d.phase
                        )}`}
                      >
                        {phaseLabel(d.phase)}
                      </span>
                      <span className="text-muted-foreground shrink-0">
                        L{d.line}:C{d.col}
                      </span>
                      <span className="text-foreground">{d.message}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <details className="text-xs text-muted-foreground bg-card border border-border rounded-lg p-3">
            <summary className="cursor-pointer font-semibold text-foreground">
              Référence du langage
            </summary>
            <pre className="mt-2 whitespace-pre-wrap leading-relaxed">{`// Syntaxe stricte : (args) et ; obligatoires
forward(N);   back(N);            // avance / recule
right(deg);   left(deg);          // rotation
let x = expr;                     // déclare    x = expr;   (assigne)
repeat(N) { ... }
if(expr CMP expr) { ... } else { ... }
// CMP : < > <= >= == !=

color("L", "#ff0000");            // L = couleur de la ligne (trait)
color("P", "#00ff00");            // P = couleur du Personnage (tortue)
width(N);                         // épaisseur du trait
speed(N);                         // 1 (lent) .. 10 (rapide)
penup();   pendown();             // lève / pose la plume
clear();                          // efface la trace
goto(x, y);                       // téléporte la tortue

// Tableaux indexés (séquences réutilisables)
tab(2) = {
  { forward(1); right(90); },
  { forward(2); left(90); }
};
tab(1);                           // exécute la 1ère séquence

func nom(a, b) { return a + b; }
nom(1, 2);                        // appel de fonction
random(N);                        // entier 0..N-1
isWall();                         // 1 si mur devant, sinon 0`}</pre>
          </details>
        </section>

        {/* Labyrinthe */}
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
              <RotateCcw className="w-4 h-4" /> Nouveau
            </Button>
            <div className="px-3 py-1.5 rounded-lg bg-card border border-border text-xs">
              <span className="text-muted-foreground">Étape </span>
              <span className="font-mono font-bold text-primary">
                {stepIdx}/{steps.length}
              </span>
            </div>
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-card border border-border">
              <Switch
                id="auto-restart"
                checked={autoRestart}
                onCheckedChange={setAutoRestart}
              />
              <Label htmlFor="auto-restart" className="text-xs cursor-pointer">
                Auto-reset après victoire
              </Label>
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
              turtleColor={turtleColor}
            />
            {won && (
              <div className="absolute inset-0 flex items-center justify-center backdrop-blur-sm bg-background/70 rounded-2xl">
                <div className="text-center space-y-3 animate-win-pop">
                  <Trophy className="w-12 h-12 mx-auto text-primary" />
                  <h2 className="text-2xl font-bold text-gradient">
                    Sortie atteinte !
                  </h2>
                  {autoRestart ? (
                    <p className="text-xs text-muted-foreground">
                      Nouveau labyrinthe dans un instant…
                    </p>
                  ) : (
                    <Button onClick={() => newMaze()} className="gap-2">
                      <RotateCcw className="w-4 h-4" /> Nouveau labyrinthe
                    </Button>
                  )}
                </div>
              </div>
            )}
          </div>

          <p className="text-xs text-muted-foreground text-center max-w-sm">
            Sortie en ({cellsX - 1}, {cellsY - 1}). La tortue commence en (0, 0)
            tournée vers le haut. Les murs bloquent le mouvement : tournez
            avant d'avancer.
          </p>
        </section>
      </div>
    </div>
  );
};

export default MazeGame;
