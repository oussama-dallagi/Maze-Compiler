import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, ChevronDown, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { debugCompile, type DebugResult } from "@/compiler";
import type { Stmt, Expr } from "@/compiler/types";

// ---------- AST tree node ----------
function ExprNode({ e }: { e: Expr | undefined }) {
  if (!e) return <span className="text-muted-foreground">∅</span>;
  switch (e.kind) {
    case "Num":
      return <span className="text-primary">Num({e.value})</span>;
    case "Str":
      return <span className="text-primary">Str("{e.value}")</span>;
    case "Var":
      return <span className="text-accent">Var({e.name})</span>;
    case "Neg":
      return (
        <span>
          Neg(
          <ExprNode e={e.expr} />)
        </span>
      );
    case "Bin":
      return (
        <span>
          Bin{e.op}(
          <ExprNode e={e.left} />, <ExprNode e={e.right} />)
        </span>
      );
    case "Call":
      return (
        <span>
          Call <span className="text-accent">{e.callee}</span>(
          {e.args.map((a, i) => (
            <span key={i}>
              {i > 0 && ", "}
              <ExprNode e={a} />
            </span>
          ))}
          )
        </span>
      );
  }
}

function StmtNode({ s, depth = 0 }: { s: Stmt; depth?: number }) {
  const [open, setOpen] = useState(true);
  const hasChildren =
    s.kind === "Repeat" ||
    s.kind === "While" ||
    s.kind === "If" ||
    s.kind === "Func" ||
    s.kind === "TabDecl";

  const header = (() => {
    switch (s.kind) {
      case "Move":
        return (
          <>
            <b className="text-primary">Move</b> {s.dir}(
            <ExprNode e={s.expr} />)
          </>
        );
      case "Turn":
        return (
          <>
            <b className="text-primary">Turn</b> {s.dir}(
            <ExprNode e={s.expr} />)
          </>
        );
      case "Color":
        return (
          <>
            <b className="text-primary">Color</b>({s.target},{" "}
            <ExprNode e={s.expr} />)
          </>
        );
      case "Speed":
        return (
          <>
            <b className="text-primary">Speed</b>(<ExprNode e={s.expr} />)
          </>
        );
      case "Repeat":
        return (
          <>
            <b className="text-primary">Repeat</b>(<ExprNode e={s.count} />){" "}
            <span className="text-muted-foreground">
              [{s.body.length} stmts]
            </span>
          </>
        );
      case "While":
        return (
          <>
            <b className="text-primary">While</b> (
            <ExprNode e={s.cond.left} /> {s.cond.op}{" "}
            <ExprNode e={s.cond.right} />){" "}
            <span className="text-muted-foreground">
              [{s.body.length} stmts]
            </span>
          </>
        );
      case "If":
        return (
          <>
            <b className="text-primary">If</b> (<ExprNode e={s.cond.left} />{" "}
            {s.cond.op} <ExprNode e={s.cond.right} />){" "}
            <span className="text-muted-foreground">
              then [{s.then.length}]
              {s.else ? ` else [${s.else.length}]` : ""}
            </span>
          </>
        );
      case "Let":
        return (
          <>
            <b className="text-accent">Let</b>{" "}
            <span className="font-semibold">{s.name}</span> ={" "}
            <ExprNode e={s.expr} />
          </>
        );
      case "Assign":
        return (
          <>
            <b className="text-accent">Assign</b>{" "}
            <span className="font-semibold">{s.name}</span> ={" "}
            <ExprNode e={s.expr} />
          </>
        );
      case "Func":
        return (
          <>
            <b className="text-primary">Func</b>{" "}
            <span className="font-semibold">{s.name}</span>(
            {s.params.join(", ")}){" "}
            <span className="text-muted-foreground">
              [{s.body.length} stmts]
            </span>
          </>
        );
      case "Return":
        return (
          <>
            <b className="text-primary">Return</b>{" "}
            <ExprNode e={s.expr} />
          </>
        );
      case "TabDecl":
        return (
          <>
            <b className="text-primary">TabDecl</b> size={s.size}{" "}
            <span className="text-muted-foreground">
              [{s.sequences.length} séquences]
            </span>
          </>
        );
      case "TabCall":
        return (
          <>
            <b className="text-primary">TabCall</b>(<ExprNode e={s.index} />)
          </>
        );
      case "ExprStmt":
        return (
          <>
            <b className="text-muted-foreground">ExprStmt</b>{" "}
            <ExprNode e={s.expr} />
          </>
        );
    }
  })();

  return (
    <div style={{ marginLeft: depth * 16 }} className="text-xs">
      <div className="flex items-start gap-1 py-0.5">
        {hasChildren ? (
          <button
            onClick={() => setOpen((o) => !o)}
            className="text-muted-foreground hover:text-foreground shrink-0 mt-0.5"
            aria-label="toggle"
          >
            {open ? (
              <ChevronDown className="w-3 h-3" />
            ) : (
              <ChevronRight className="w-3 h-3" />
            )}
          </button>
        ) : (
          <span className="w-3 h-3 shrink-0" />
        )}
        <span className="text-muted-foreground shrink-0">L{s.line}</span>
        <span className="font-mono">{header}</span>
      </div>
      {open && hasChildren && (
        <div className="border-l border-border ml-1.5 pl-1">
          {s.kind === "Repeat" || s.kind === "While" || s.kind === "Func"
            ? s.body.map((c, i) => (
                <StmtNode key={i} s={c} depth={depth + 1} />
              ))
            : null}
          {s.kind === "If" && (
            <>
              <div
                style={{ marginLeft: (depth + 1) * 16 }}
                className="text-[10px] text-muted-foreground mt-1"
              >
                then:
              </div>
              {s.then.map((c, i) => (
                <StmtNode key={`t${i}`} s={c} depth={depth + 1} />
              ))}
              {s.else && (
                <>
                  <div
                    style={{ marginLeft: (depth + 1) * 16 }}
                    className="text-[10px] text-muted-foreground mt-1"
                  >
                    else:
                  </div>
                  {s.else.map((c, i) => (
                    <StmtNode key={`e${i}`} s={c} depth={depth + 1} />
                  ))}
                </>
              )}
            </>
          )}
          {s.kind === "TabDecl" &&
            s.sequences.map((seq, i) => (
              <div key={i}>
                <div
                  style={{ marginLeft: (depth + 1) * 16 }}
                  className="text-[10px] text-muted-foreground mt-1"
                >
                  séquence {i + 1}:
                </div>
                {seq.map((c, j) => (
                  <StmtNode key={`s${i}-${j}`} s={c} depth={depth + 1} />
                ))}
              </div>
            ))}
        </div>
      )}
    </div>
  );
}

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

          {/* AST */}
          <section className="lg:col-span-2">
            <h2 className="text-sm font-semibold text-muted-foreground mb-2">
              Arbre Syntaxique Abstrait (AST) — {result.ast.length} instruction
              {result.ast.length > 1 ? "s" : ""} racine
            </h2>
            <div className="rounded-lg border border-border bg-card p-3 max-h-[500px] overflow-auto">
              {result.ast.length === 0 ? (
                <div className="text-xs text-muted-foreground">AST vide.</div>
              ) : (
                result.ast.map((s, i) => <StmtNode key={i} s={s} />)
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
};

export default Debug;
