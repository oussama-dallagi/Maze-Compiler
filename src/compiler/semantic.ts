// =====================================================================
// Analyse sémantique
// Vérifie : variables déclarées, redéclarations, fonctions connues,
// arité des appels.
// =====================================================================

import { CompilerError, Expr, Stmt } from "./types";

const BUILTIN_FUNCS: Record<string, number> = {
  // nom -> arité (-1 = variable)
  random: 1, // random(max)
  isWall: 0, // isWall() — capteur devant
};

export class SemanticAnalyzer {
  private errors: CompilerError[] = [];
  private functions = new Map<string, number>(); // nom -> arité

  public analyze(ast: Stmt[]): CompilerError[] {
    // Pré-scan des fonctions déclarées (pour l'appel avant déclaration)
    for (const s of ast) {
      if (s.kind === "Func") {
        if (this.functions.has(s.name) || BUILTIN_FUNCS[s.name] !== undefined) {
          this.errors.push({
            type: "Semantic",
            message: `Fonction "${s.name}" déjà déclarée`,
            line: s.line,
            column: s.column,
            length: s.name.length,
          });
        }
        this.functions.set(s.name, s.params.length);
      }
    }
    this.checkStmts(ast, new Set());
    return this.errors;
  }

  private checkStmts(stmts: Stmt[], scope: Set<string>): void {
    for (const s of stmts) {
      switch (s.kind) {
        case "Move":
        case "Turn":
        case "Color":
        case "Width":
        case "Speed":
          this.checkExpr(s.expr, scope);
          break;
        case "PenUp":
        case "PenDown":
        case "Clear":
          break;
        case "Goto":
          this.checkExpr(s.x, scope);
          this.checkExpr(s.y, scope);
          break;
        case "Repeat":
          this.checkExpr(s.count, scope);
          this.checkStmts(s.body, new Set(scope));
          break;
        case "If":
          this.checkExpr(s.cond.left, scope);
          this.checkExpr(s.cond.right, scope);
          this.checkStmts(s.then, new Set(scope));
          if (s.else) this.checkStmts(s.else, new Set(scope));
          break;
        case "Let":
          this.checkExpr(s.expr, scope);
          if (scope.has(s.name)) {
            this.errors.push({
              type: "Semantic",
              message: `Variable "${s.name}" déjà déclarée`,
              line: s.line,
              column: s.column,
              length: s.name.length,
            });
          } else {
            scope.add(s.name);
          }
          break;
        case "Assign":
          if (!scope.has(s.name)) {
            this.errors.push({
              type: "Semantic",
              message: `Variable "${s.name}" non déclarée (utilisez "let")`,
              line: s.line,
              column: s.column,
              length: s.name.length,
            });
          }
          this.checkExpr(s.expr, scope);
          break;
        case "Func": {
          const inner = new Set<string>(s.params);
          this.checkStmts(s.body, inner);
          break;
        }
        case "TabDecl":
          for (const seq of s.sequences) {
            this.checkStmts(seq, new Set(scope));
          }
          break;
        case "TabCall":
          this.checkExpr(s.index, scope);
          break;
        case "Return":
          if (s.expr) this.checkExpr(s.expr, scope);
          break;
        case "ExprStmt":
          this.checkExpr(s.expr, scope);
          break;
      }
    }
  }

  private checkExpr(e: Expr, scope: Set<string>): void {
    switch (e.kind) {
      case "Num":
      case "Str":
        return;
      case "Var":
        if (!scope.has(e.name)) {
          this.errors.push({
            type: "Semantic",
            message: `Variable "${e.name}" non déclarée`,
            line: e.line,
            column: e.column,
            length: e.name.length,
          });
        }
        return;
      case "Neg":
        this.checkExpr(e.expr, scope);
        return;
      case "Bin":
        this.checkExpr(e.left, scope);
        this.checkExpr(e.right, scope);
        return;
      case "Call": {
        const arity =
          this.functions.get(e.callee) ?? BUILTIN_FUNCS[e.callee];
        if (arity === undefined) {
          this.errors.push({
            type: "Semantic",
            message: `Fonction "${e.callee}" inconnue`,
            line: e.line,
            column: e.column,
            length: e.callee.length,
          });
        } else if (arity !== -1 && arity !== e.args.length) {
          this.errors.push({
            type: "Semantic",
            message: `"${e.callee}" attend ${arity} argument(s), reçu ${e.args.length}`,
            line: e.line,
            column: e.column,
            length: e.callee.length,
          });
        }
        for (const a of e.args) this.checkExpr(a, scope);
        return;
      }
    }
  }
}
