// =====================================================================
// Interpréteur : parcourt l'AST et produit la liste de TurtleStep
// (commandes consommées par l'animation à l'écran).
// =====================================================================

import {
  CompilerError,
  Cond,
  Expr,
  Stmt,
  TurtleStep,
} from "./types";

const MAX_STEPS = 8000;

interface ReturnSignal {
  __return: true;
  value: number | string;
}

export interface InterpretContext {
  /** Capteur isWall(): vrai si un mur est juste devant la tortue. */
  isWall?: () => boolean;
}

export class Interpreter {
  private steps: TurtleStep[] = [];
  private errors: CompilerError[] = [];
  private functions = new Map<
    string,
    { params: string[]; body: Stmt[] }
  >();
  /** Tableau global de séquences (déclaré via tab(n)={...}). */
  private tabs: Stmt[][] = [];
  /** Angle simulé (0 = nord). Sert au calcul des vecteurs de move. */
  private angle = 0;
  private ctx: InterpretContext;

  constructor(ctx: InterpretContext = {}) {
    this.ctx = ctx;
  }

  public run(
    ast: Stmt[]
  ): { steps: TurtleStep[]; errors: CompilerError[] } {
    // Enregistrer les fonctions et tableaux au préalable
    for (const s of ast) {
      if (s.kind === "Func") {
        this.functions.set(s.name, { params: s.params, body: s.body });
      } else if (s.kind === "TabDecl") {
        this.tabs = s.sequences;
      }
    }
    this.execBlock(ast, new Map());
    return { steps: this.steps, errors: this.errors };
  }

  // ---------- Exécution ----------

  private execBlock(
    stmts: Stmt[],
    scope: Map<string, number | string>
  ): ReturnSignal | null {
    for (const s of stmts) {
      if (this.steps.length > MAX_STEPS) {
        this.errors.push({
          type: "Runtime",
          message: `Limite de ${MAX_STEPS} étapes dépassée (boucle infinie ?)`,
          line: s.line,
          column: s.column,
        });
        return null;
      }
      const r = this.execStmt(s, scope);
      if (r) return r;
    }
    return null;
  }

  private execStmt(
    s: Stmt,
    scope: Map<string, number | string>
  ): ReturnSignal | null {
    switch (s.kind) {
      case "Move": {
        const dist = this.toNum(this.evalExpr(s.expr, scope));
        const sign = s.dir === "forward" ? 1 : -1;
        const rad = (this.angle * Math.PI) / 180;
        const dx = Math.sin(rad) * dist * sign;
        const dy = -Math.cos(rad) * dist * sign;
        this.steps.push({ kind: "move", dx, dy, pen: true, line: s.line });
        return null;
      }
      case "Turn": {
        const deg = this.toNum(this.evalExpr(s.expr, scope));
        const delta = s.dir === "right" ? deg : -deg;
        this.angle = (this.angle + delta) % 360;
        this.steps.push({ kind: "turn", deg: delta, line: s.line });
        return null;
      }
      case "Color": {
        const v = this.evalExpr(s.expr, scope);
        const color = typeof v === "string" ? v : String(v);
        this.steps.push({
          kind: "color",
          target: s.target,
          color,
          line: s.line,
        });
        return null;
      }
      case "Speed": {
        const sp = this.toNum(this.evalExpr(s.expr, scope));
        this.steps.push({ kind: "speed", speed: sp, line: s.line });
        return null;
      }
      case "Repeat": {
        const n = Math.floor(this.toNum(this.evalExpr(s.count, scope)));
        if (n <= 0) {
          this.errors.push({
            type: "Runtime",
            message: `repeat(n) attend n > 0 (reçu ${n})`,
            line: s.line,
            column: s.column,
          });
          return null;
        }
        for (let i = 0; i < n; i++) {
          const r = this.execBlock(s.body, new Map(scope));
          if (r) return r;
          if (this.steps.length > MAX_STEPS) return null;
        }
        return null;
      }
      case "While": {
        let guard = 0;
        while (this.evalCond(s.cond, scope)) {
          const r = this.execBlock(s.body, new Map(scope));
          if (r) return r;
          if (this.steps.length > MAX_STEPS) return null;
          if (++guard > MAX_STEPS) {
            this.errors.push({
              type: "Runtime",
              message: "tantque : limite d'itérations dépassée (boucle infinie ?)",
              line: s.line,
              column: s.column,
            });
            return null;
          }
        }
        return null;
      }
      case "If": {
        const ok = this.evalCond(s.cond, scope);
        if (ok) return this.execBlock(s.then, new Map(scope));
        if (s.else) return this.execBlock(s.else, new Map(scope));
        return null;
      }
      case "Let":
        scope.set(s.name, this.evalExpr(s.expr, scope));
        return null;
      case "Assign":
        scope.set(s.name, this.evalExpr(s.expr, scope));
        return null;
      case "Func":
        // déjà enregistrée à l'init
        return null;
      case "TabDecl":
        // déjà enregistré à l'init — rien à faire ici
        return null;
      case "TabCall": {
        const idx = Math.floor(this.toNum(this.evalExpr(s.index, scope)));
        // 1-based pour rester intuitif côté utilisateur
        const seq = this.tabs[idx - 1];
        if (!seq) {
          this.errors.push({
            type: "Runtime",
            message: `tab(${idx}) hors limites (taille ${this.tabs.length})`,
            line: s.line,
            column: s.column,
          });
          return null;
        }
        return this.execBlock(seq, new Map(scope));
      }
      case "Return":
        return {
          __return: true,
          value: s.expr ? this.evalExpr(s.expr, scope) : 0,
        };
      case "ExprStmt":
        this.evalExpr(s.expr, scope);
        return null;
    }
  }

  // ---------- Évaluation ----------

  private evalExpr(
    e: Expr,
    scope: Map<string, number | string>
  ): number | string {
    switch (e.kind) {
      case "Num":
        return e.value;
      case "Str":
        return e.value;
      case "Var": {
        const v = scope.get(e.name);
        return v === undefined ? 0 : v;
      }
      case "Neg":
        return -this.toNum(this.evalExpr(e.expr, scope));
      case "Bin": {
        const l = this.toNum(this.evalExpr(e.left, scope));
        const r = this.toNum(this.evalExpr(e.right, scope));
        switch (e.op) {
          case "+":
            return l + r;
          case "-":
            return l - r;
          case "*":
            return l * r;
          case "/":
            if (r === 0) {
              this.errors.push({
                type: "Runtime",
                message: "Division par zéro",
                line: e.line,
                column: e.column,
              });
              return 0;
            }
            return l / r;
        }
        return 0;
      }
      case "Call":
        return this.callFunction(e, scope);
    }
  }

  private callFunction(
    call: Extract<Expr, { kind: "Call" }>,
    scope: Map<string, number | string>
  ): number | string {
    // Built-ins
    if (call.callee === "random") {
      const max = this.toNum(this.evalExpr(call.args[0], scope));
      return Math.floor(Math.random() * Math.max(1, max));
    }
    if (call.callee === "isWall" || call.callee === "iswall") {
      return this.ctx.isWall ? (this.ctx.isWall() ? 1 : 0) : 0;
    }
    // Fonctions utilisateur
    const fn = this.functions.get(call.callee);
    if (!fn) {
      this.errors.push({
        type: "Runtime",
        message: `Fonction "${call.callee}" inconnue`,
        line: call.line,
        column: call.column,
      });
      return 0;
    }
    const local = new Map<string, number | string>();
    for (let i = 0; i < fn.params.length; i++) {
      local.set(
        fn.params[i],
        call.args[i] ? this.evalExpr(call.args[i], scope) : 0
      );
    }
    const r = this.execBlock(fn.body, local);
    return r ? r.value : 0;
  }

  private evalCond(
    c: Cond,
    scope: Map<string, number | string>
  ): boolean {
    const l = this.toNum(this.evalExpr(c.left, scope));
    const r = this.toNum(this.evalExpr(c.right, scope));
    switch (c.op) {
      case "<":
        return l < r;
      case ">":
        return l > r;
      case "<=":
        return l <= r;
      case ">=":
        return l >= r;
      case "==":
        return l === r;
      case "!=":
        return l !== r;
    }
  }

  private toNum(v: number | string): number {
    return typeof v === "number" ? v : parseFloat(v) || 0;
  }
}
