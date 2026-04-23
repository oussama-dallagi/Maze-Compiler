import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { debugCompile, type DebugResult } from "@/compiler";
import type { Stmt, Expr } from "@/compiler/types";

// ============================================================
// Construction d'un arbre générique { label, kind, children }
// ============================================================
type TreeNode = {
  label: string;
  kind: "stmt" | "expr" | "meta";
  children: TreeNode[];
};

function exprToTree(e: Expr | undefined): TreeNode {
  if (!e) return { label: "∅", kind: "expr", children: [] };
  switch (e.kind) {
    case "Num":
      return { label: `Num\n${e.value}`, kind: "expr", children: [] };
    case "Str":
      return { label: `Str\n"${e.value}"`, kind: "expr", children: [] };
    case "Var":
      return { label: `Var\n${e.name}`, kind: "expr", children: [] };
    case "Neg":
      return {
        label: "Neg",
        kind: "expr",
        children: [exprToTree(e.expr)],
      };
    case "Bin":
      return {
        label: `Op ${e.op}`,
        kind: "expr",
        children: [exprToTree(e.left), exprToTree(e.right)],
      };
    case "Call":
      return {
        label: `Call\n${e.callee}`,
        kind: "expr",
        children: e.args.map(exprToTree),
      };
  }
}

function stmtToTree(s: Stmt): TreeNode {
  switch (s.kind) {
    case "Move":
      return {
        label: `Move\n${s.dir}`,
        kind: "stmt",
        children: [exprToTree(s.expr)],
      };
    case "Turn":
      return {
        label: `Turn\n${s.dir}`,
        kind: "stmt",
        children: [exprToTree(s.expr)],
      };
    case "Color":
      return {
        label: `Color\n${s.target}`,
        kind: "stmt",
        children: [exprToTree(s.expr)],
      };
    case "Speed":
      return {
        label: "Speed",
        kind: "stmt",
        children: [exprToTree(s.expr)],
      };
    case "Repeat":
      return {
        label: "Repeat",
        kind: "stmt",
        children: [
          { label: "count", kind: "meta", children: [exprToTree(s.count)] },
          {
            label: "body",
            kind: "meta",
            children: s.body.map(stmtToTree),
          },
        ],
      };
    case "While":
      return {
        label: "While",
        kind: "stmt",
        children: [
          {
            label: `cond ${s.cond.op}`,
            kind: "meta",
            children: [exprToTree(s.cond.left), exprToTree(s.cond.right)],
          },
          { label: "body", kind: "meta", children: s.body.map(stmtToTree) },
        ],
      };
    case "If": {
      const kids: TreeNode[] = [
        {
          label: `cond ${s.cond.op}`,
          kind: "meta",
          children: [exprToTree(s.cond.left), exprToTree(s.cond.right)],
        },
        { label: "then", kind: "meta", children: s.then.map(stmtToTree) },
      ];
      if (s.else)
        kids.push({
          label: "else",
          kind: "meta",
          children: s.else.map(stmtToTree),
        });
      return { label: "If", kind: "stmt", children: kids };
    }
    case "Let":
      return {
        label: `Let\n${s.name}`,
        kind: "stmt",
        children: [exprToTree(s.expr)],
      };
    case "Assign":
      return {
        label: `Assign\n${s.name}`,
        kind: "stmt",
        children: [exprToTree(s.expr)],
      };
    case "Func":
      return {
        label: `Func\n${s.name}(${s.params.join(",")})`,
        kind: "stmt",
        children: [
          { label: "body", kind: "meta", children: s.body.map(stmtToTree) },
        ],
      };
    case "Return":
      return {
        label: "Return",
        kind: "stmt",
        children: [exprToTree(s.expr)],
      };
    case "TabDecl":
      return {
        label: `TabDecl\nsize=${s.size}`,
        kind: "stmt",
        children: s.sequences.map((seq, i) => ({
          label: `seq ${i + 1}`,
          kind: "meta",
          children: seq.map(stmtToTree),
        })),
      };
    case "TabCall":
      return {
        label: "TabCall",
        kind: "stmt",
        children: [exprToTree(s.index)],
      };
    case "ExprStmt":
      return {
        label: "ExprStmt",
        kind: "stmt",
        children: [exprToTree(s.expr)],
      };
  }
}

// ============================================================
// Layout d'arbre — variante de Reingold-Tilford simplifiée
// ============================================================
type Positioned = {
  label: string;
  kind: TreeNode["kind"];
  x: number;
  y: number;
  width: number;
  children: Positioned[];
};

const NODE_W = 92;
const NODE_H = 46;
const H_GAP = 18; // espace horizontal entre frères
const V_GAP = 30; // espace vertical entre niveaux

function layout(node: TreeNode, depth = 0): Positioned {
  const children = node.children.map((c) => layout(c, depth + 1));
  let width: number;
  if (children.length === 0) {
    width = NODE_W;
  } else {
    width =
      children.reduce((acc, c) => acc + c.width, 0) +
      H_GAP * (children.length - 1);
    width = Math.max(width, NODE_W);
  }
  // place enfants côte à côte
  let cursor = 0;
  const childrenWidth =
    children.reduce((acc, c) => acc + c.width, 0) +
    H_GAP * Math.max(0, children.length - 1);
  const startX = (width - childrenWidth) / 2;
  for (const c of children) {
    shiftX(c, startX + cursor + c.width / 2 - c.width / 2);
    // Nous voulons positionner le centre de c à startX + cursor + c.width/2
    // Mais shiftX ajoute simplement; redéfinissons proprement :
    cursor += c.width + H_GAP;
  }
  // Redo with absolute positions: easier to set x recursively below.
  return {
    ...node,
    x: width / 2, // centre du nœud dans son sous-arbre
    y: depth * (NODE_H + V_GAP),
    width,
    children,
  };
}

function shiftX(node: Positioned, dx: number) {
  node.x += dx;
  for (const c of node.children) shiftX(c, dx);
}

// Recalcule positions absolues une fois layout initial fait
function place(node: Positioned, offsetX: number, depth: number) {
  const childrenWidth =
    node.children.reduce((acc, c) => acc + c.width, 0) +
    H_GAP * Math.max(0, node.children.length - 1);
  const startX = offsetX + (node.width - childrenWidth) / 2;
  let cursor = startX;
  for (const c of node.children) {
    place(c, cursor, depth + 1);
    cursor += c.width + H_GAP;
  }
  node.x = offsetX + node.width / 2;
  node.y = depth * (NODE_H + V_GAP);
}

function collectEdges(
  node: Positioned,
  edges: Array<{ x1: number; y1: number; x2: number; y2: number }> = []
) {
  for (const c of node.children) {
    edges.push({
      x1: node.x,
      y1: node.y + NODE_H,
      x2: c.x,
      y2: c.y,
    });
    collectEdges(c, edges);
  }
  return edges;
}

function collectNodes(node: Positioned, nodes: Positioned[] = []) {
  nodes.push(node);
  for (const c of node.children) collectNodes(c, nodes);
  return nodes;
}

// ============================================================
// Composant arbre visuel (SVG)
// ============================================================
function AstTree({ root }: { root: TreeNode }) {
  const positioned = useMemo(() => {
    const tree = layout(root);
    place(tree, 0, 0);
    return tree;
  }, [root]);

  const nodes = collectNodes(positioned);
  const edges = collectEdges(positioned);

  const maxX = Math.max(...nodes.map((n) => n.x)) + NODE_W / 2 + 10;
  const maxY = Math.max(...nodes.map((n) => n.y)) + NODE_H + 10;
  const minX = Math.min(...nodes.map((n) => n.x)) - NODE_W / 2 - 10;

  const width = maxX - minX;
  const height = maxY;

  const colorFor = (k: TreeNode["kind"]) => {
    if (k === "stmt") return "hsl(var(--primary))";
    if (k === "expr") return "hsl(var(--accent))";
    return "hsl(var(--muted))";
  };
  const textColorFor = (k: TreeNode["kind"]) => {
    if (k === "stmt") return "hsl(var(--primary-foreground))";
    if (k === "expr") return "hsl(var(--accent-foreground))";
    return "hsl(var(--muted-foreground))";
  };

  return (
    <svg
      width={width}
      height={height}
      viewBox={`${minX} 0 ${width} ${height}`}
      className="block"
    >
      {edges.map((e, i) => (
        <line
          key={i}
          x1={e.x1}
          y1={e.y1}
          x2={e.x2}
          y2={e.y2}
          stroke="hsl(var(--border))"
          strokeWidth={1.5}
        />
      ))}
      {nodes.map((n, i) => {
        const lines = n.label.split("\n");
        return (
          <g key={i} transform={`translate(${n.x - NODE_W / 2}, ${n.y})`}>
            <rect
              width={NODE_W}
              height={NODE_H}
              rx={8}
              ry={8}
              fill={colorFor(n.kind)}
              stroke="hsl(var(--border))"
              strokeWidth={1}
            />
            {lines.map((ln, li) => (
              <text
                key={li}
                x={NODE_W / 2}
                y={
                  lines.length === 1
                    ? NODE_H / 2 + 4
                    : 16 + li * 14
                }
                textAnchor="middle"
                fontSize={li === 0 ? 11 : 10}
                fontFamily="ui-monospace, monospace"
                fontWeight={li === 0 ? 600 : 400}
                fill={textColorFor(n.kind)}
              >
                {ln}
              </text>
            ))}
          </g>
        );
      })}
    </svg>
  );
}

// ============================================================
// Page Debug
// ============================================================
const Debug = () => {
  const [code, setCode] = useState<string>("");

  useEffect(() => {
    const stored = sessionStorage.getItem("debug-code");
    setCode(stored ?? "");
  }, []);

  const result: DebugResult | null = useMemo(
    () => (code ? debugCompile(code) : null),
    [code]
  );

  // Construit un arbre racine "Program" qui regroupe toutes les instructions.
  const programTree: TreeNode | null = useMemo(() => {
    if (!result || result.ast.length === 0) return null;
    return {
      label: "Program",
      kind: "meta",
      children: result.ast.map(stmtToTree),
    };
  }, [result]);

  return (
    <div className="min-h-screen px-4 py-6 max-w-6xl mx-auto">
      <header className="flex items-center gap-3 mb-6">
        <Link to="/">
          <Button variant="outline" size="sm" className="gap-1">
            <ArrowLeft className="w-4 h-4" /> Retour
          </Button>
        </Link>
        <h1 className="text-2xl md:text-3xl font-bold text-gradient">
          Debugger — Tokens, Variables &amp; AST
        </h1>
      </header>

      {!code && (
        <div className="rounded-lg border border-border bg-card p-6 text-sm text-muted-foreground">
          Aucun code chargé. Retournez à l'éditeur et cliquez sur le bouton{" "}
          <span className="font-mono font-semibold">Debug</span>.
        </div>
      )}

      {code && result && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Code source */}
          <section className="lg:col-span-2">
            <h2 className="text-sm font-semibold text-muted-foreground mb-2">
              Code source analysé
            </h2>
            <pre className="rounded-lg border border-border bg-card p-3 text-xs font-mono overflow-auto max-h-48 whitespace-pre-wrap">
              {code}
            </pre>
          </section>

          {/* Diagnostics */}
          {result.diagnostics.length > 0 && (
            <section className="lg:col-span-2">
              <h2 className="text-sm font-semibold text-destructive mb-2">
                Diagnostics ({result.diagnostics.length})
              </h2>
              <div className="rounded-lg border border-destructive/50 bg-destructive/5 p-3 text-xs font-mono max-h-40 overflow-auto space-y-1">
                {result.diagnostics.map((d, i) => (
                  <div key={i}>
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-destructive text-destructive-foreground mr-2">
                      {d.phase}
                    </span>
                    <span className="text-muted-foreground">
                      L{d.line}:C{d.col}
                    </span>{" "}
                    <span>{d.message}</span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Tokens */}
          <section>
            <h2 className="text-sm font-semibold text-muted-foreground mb-2">
              Tokens ({result.tokens.length - 1})
            </h2>
            <div className="rounded-lg border border-border bg-card p-3 max-h-96 overflow-auto">
              <table className="w-full text-xs font-mono">
                <thead className="text-muted-foreground border-b border-border">
                  <tr>
                    <th className="text-left py-1">#</th>
                    <th className="text-left py-1">Type</th>
                    <th className="text-left py-1">Valeur</th>
                    <th className="text-left py-1">L:C</th>
                  </tr>
                </thead>
                <tbody>
                  {result.tokens.slice(0, -1).map((t, i) => (
                    <tr key={i} className="border-b border-border/40">
                      <td className="py-0.5 text-muted-foreground">{i}</td>
                      <td className="py-0.5 text-primary">{t.type}</td>
                      <td className="py-0.5">{t.value || "—"}</td>
                      <td className="py-0.5 text-muted-foreground">
                        {t.line}:{t.column}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Variables */}
          <section>
            <h2 className="text-sm font-semibold text-muted-foreground mb-2">
              Variables déclarées ({result.variables.length})
            </h2>
            <div className="rounded-lg border border-border bg-card p-3 max-h-96 overflow-auto">
              {result.variables.length === 0 ? (
                <div className="text-xs text-muted-foreground">
                  Aucune variable déclarée.
                </div>
              ) : (
                <table className="w-full text-xs font-mono">
                  <thead className="text-muted-foreground border-b border-border">
                    <tr>
                      <th className="text-left py-1">Nom</th>
                      <th className="text-left py-1">Valeur / expr</th>
                      <th className="text-left py-1">Portée</th>
                      <th className="text-left py-1">Ligne</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.variables.map((v, i) => (
                      <tr key={i} className="border-b border-border/40">
                        <td className="py-0.5 text-accent font-semibold">
                          {v.name}
                        </td>
                        <td className="py-0.5">{v.expr}</td>
                        <td className="py-0.5 text-muted-foreground">
                          {v.scope}
                        </td>
                        <td className="py-0.5 text-muted-foreground">
                          {v.line}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </section>

          {/* AST graphique */}
          <section className="lg:col-span-2">
            <h2 className="text-sm font-semibold text-muted-foreground mb-2">
              Arbre Syntaxique Abstrait (AST) — visualisation
            </h2>
            <div className="rounded-lg border border-border bg-card p-4 overflow-auto max-h-[640px]">
              {programTree ? (
                <AstTree root={programTree} />
              ) : (
                <div className="text-xs text-muted-foreground">AST vide.</div>
              )}
            </div>
            <div className="mt-2 flex gap-3 text-[11px] text-muted-foreground">
              <span className="flex items-center gap-1">
                <span className="inline-block w-3 h-3 rounded bg-primary" />
                Statement
              </span>
              <span className="flex items-center gap-1">
                <span className="inline-block w-3 h-3 rounded bg-accent" />
                Expression
              </span>
              <span className="flex items-center gap-1">
                <span className="inline-block w-3 h-3 rounded bg-muted" />
                Groupe (body / cond / seq)
              </span>
            </div>
          </section>
        </div>
      )}
    </div>
  );
};

export default Debug;
