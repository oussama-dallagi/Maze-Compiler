// Mini compilateur pour un langage type Logo : analyse lexicale, syntaxique
// et sémantique. Produit un AST puis une liste d'étapes (steps) à animer.
//
// Grammaire (simplifiée) :
//   program     := stmt*
//   stmt        := move | turn | repeat | if | let | assign
//   move        := ("forward" | "back") expr
//   turn        := ("right" | "left") expr
//   repeat      := "repeat" expr block
//   if          := "if" cond block ("else" block)?
//   let         := "let" IDENT "=" expr
//   assign      := IDENT "=" expr
//   block       := "{" stmt* "}"
//   cond        := expr CMP expr        (CMP : < > <= >= == !=)
//   expr        := term (("+"|"-") term)*
//   term        := factor (("*"|"/") factor)*
//   factor      := NUMBER | IDENT | "(" expr ")" | "-" factor

// ---------- Types ----------

export type Pos = { line: number; col: number };

export interface Diagnostic {
  phase: "lexical" | "syntax" | "semantic" | "runtime";
  message: string;
  line: number;
  col: number;
  length?: number;
}

export type TokenKind =
  | "number"
  | "ident"
  | "keyword"
  | "lbrace"
  | "rbrace"
  | "lparen"
  | "rparen"
  | "op"
  | "cmp"
  | "assign"
  | "eof";

export interface Token {
  kind: TokenKind;
  value: string;
  line: number;
  col: number;
}

const KEYWORDS = new Set([
  "forward",
  "back",
  "right",
  "left",
  "repeat",
  "if",
  "else",
  "let",
]);

// ---------- Lexer ----------

export function tokenize(
  src: string
): { tokens: Token[]; errors: Diagnostic[] } {
  const tokens: Token[] = [];
  const errors: Diagnostic[] = [];
  let i = 0;
  let line = 1;
  let col = 1;

  const peek = (o = 0) => src[i + o];
  const advance = () => {
    const ch = src[i++];
    if (ch === "\n") {
      line++;
      col = 1;
    } else {
      col++;
    }
    return ch;
  };

  while (i < src.length) {
    const ch = peek();

    // whitespace
    if (ch === " " || ch === "\t" || ch === "\r" || ch === "\n") {
      advance();
      continue;
    }

    // line comment //
    if (ch === "/" && peek(1) === "/") {
      while (i < src.length && peek() !== "\n") advance();
      continue;
    }

    const startLine = line;
    const startCol = col;

    // number
    if (/[0-9]/.test(ch)) {
      let num = "";
      while (i < src.length && /[0-9.]/.test(peek())) num += advance();
      if ((num.match(/\./g) || []).length > 1) {
        errors.push({
          phase: "lexical",
          message: `Nombre invalide "${num}"`,
          line: startLine,
          col: startCol,
          length: num.length,
        });
      }
      tokens.push({ kind: "number", value: num, line: startLine, col: startCol });
      continue;
    }

    // identifier / keyword
    if (/[A-Za-z_]/.test(ch)) {
      let id = "";
      while (i < src.length && /[A-Za-z0-9_]/.test(peek())) id += advance();
      tokens.push({
        kind: KEYWORDS.has(id) ? "keyword" : "ident",
        value: id,
        line: startLine,
        col: startCol,
      });
      continue;
    }

    // braces / parens
    if (ch === "{") {
      advance();
      tokens.push({ kind: "lbrace", value: "{", line: startLine, col: startCol });
      continue;
    }
    if (ch === "}") {
      advance();
      tokens.push({ kind: "rbrace", value: "}", line: startLine, col: startCol });
      continue;
    }
    if (ch === "(") {
      advance();
      tokens.push({ kind: "lparen", value: "(", line: startLine, col: startCol });
      continue;
    }
    if (ch === ")") {
      advance();
      tokens.push({ kind: "rparen", value: ")", line: startLine, col: startCol });
      continue;
    }

    // comparators
    if ("<>=!".includes(ch)) {
      let op = advance();
      if (peek() === "=") op += advance();
      if (op === "=") {
        tokens.push({ kind: "assign", value: "=", line: startLine, col: startCol });
      } else if (
        op === "<" ||
        op === ">" ||
        op === "<=" ||
        op === ">=" ||
        op === "==" ||
        op === "!="
      ) {
        tokens.push({ kind: "cmp", value: op, line: startLine, col: startCol });
      } else {
        errors.push({
          phase: "lexical",
          message: `Opérateur inconnu "${op}"`,
          line: startLine,
          col: startCol,
          length: op.length,
        });
      }
      continue;
    }

    // arithmetic
    if ("+-*/".includes(ch)) {
      const op = advance();
      tokens.push({ kind: "op", value: op, line: startLine, col: startCol });
      continue;
    }

    // unknown char
    const bad = advance();
    errors.push({
      phase: "lexical",
      message: `Caractère inattendu "${bad}"`,
      line: startLine,
      col: startCol,
      length: 1,
    });
  }

  tokens.push({ kind: "eof", value: "", line, col });
  return { tokens, errors };
}

// ---------- AST ----------

export type Expr =
  | { type: "num"; value: number; line: number; col: number }
  | { type: "var"; name: string; line: number; col: number }
  | { type: "bin"; op: string; left: Expr; right: Expr; line: number; col: number }
  | { type: "neg"; expr: Expr; line: number; col: number };

export type Cond = {
  type: "cmp";
  op: string;
  left: Expr;
  right: Expr;
  line: number;
  col: number;
};

export type Stmt =
  | { type: "move"; dir: "forward" | "back"; expr: Expr; line: number; col: number }
  | { type: "turn"; dir: "right" | "left"; expr: Expr; line: number; col: number }
  | { type: "repeat"; count: Expr; body: Stmt[]; line: number; col: number }
  | {
      type: "if";
      cond: Cond;
      then: Stmt[];
      else?: Stmt[];
      line: number;
      col: number;
    }
  | { type: "let"; name: string; expr: Expr; line: number; col: number }
  | { type: "assign"; name: string; expr: Expr; line: number; col: number };

// ---------- Parser ----------

export function parse(tokens: Token[]): { ast: Stmt[]; errors: Diagnostic[] } {
  let p = 0;
  const errors: Diagnostic[] = [];

  const peek = (o = 0) => tokens[p + o];
  const eat = () => tokens[p++];
  const expect = (kind: TokenKind, value?: string): Token | null => {
    const t = peek();
    if (t.kind === kind && (value === undefined || t.value === value)) {
      return eat();
    }
    errors.push({
      phase: "syntax",
      message: `Attendu ${value ?? kind}, trouvé "${t.value || t.kind}"`,
      line: t.line,
      col: t.col,
      length: Math.max(1, t.value.length),
    });
    return null;
  };

  const sync = () => {
    // Avance jusqu'à un point de synchro pour limiter les erreurs en cascade.
    while (peek().kind !== "eof") {
      const t = peek();
      if (t.kind === "rbrace") return;
      if (
        t.kind === "keyword" &&
        ["forward", "back", "right", "left", "repeat", "if", "let"].includes(
          t.value
        )
      ) {
        return;
      }
      eat();
    }
  };

  const parseProgram = (): Stmt[] => {
    const stmts: Stmt[] = [];
    while (peek().kind !== "eof") {
      const before = p;
      const s = parseStmt();
      if (s) stmts.push(s);
      else if (p === before) {
        eat();
        sync();
      }
    }
    return stmts;
  };

  const parseBlock = (): Stmt[] => {
    expect("lbrace", "{");
    const stmts: Stmt[] = [];
    while (peek().kind !== "rbrace" && peek().kind !== "eof") {
      const before = p;
      const s = parseStmt();
      if (s) stmts.push(s);
      else if (p === before) {
        eat();
        sync();
      }
    }
    expect("rbrace", "}");
    return stmts;
  };

  const parseStmt = (): Stmt | null => {
    const t = peek();
    if (t.kind === "keyword") {
      switch (t.value) {
        case "forward":
        case "back": {
          eat();
          const e = parseExpr();
          if (!e) return null;
          return { type: "move", dir: t.value, expr: e, line: t.line, col: t.col };
        }
        case "right":
        case "left": {
          eat();
          const e = parseExpr();
          if (!e) return null;
          return { type: "turn", dir: t.value, expr: e, line: t.line, col: t.col };
        }
        case "repeat": {
          eat();
          const c = parseExpr();
          if (!c) return null;
          const body = parseBlock();
          return { type: "repeat", count: c, body, line: t.line, col: t.col };
        }
        case "if": {
          eat();
          const cond = parseCond();
          if (!cond) return null;
          const thenB = parseBlock();
          let elseB: Stmt[] | undefined;
          if (peek().kind === "keyword" && peek().value === "else") {
            eat();
            elseB = parseBlock();
          }
          return {
            type: "if",
            cond,
            then: thenB,
            else: elseB,
            line: t.line,
            col: t.col,
          };
        }
        case "let": {
          eat();
          const name = expect("ident");
          if (!name) return null;
          expect("assign", "=");
          const e = parseExpr();
          if (!e) return null;
          return {
            type: "let",
            name: name.value,
            expr: e,
            line: t.line,
            col: t.col,
          };
        }
      }
    }
    if (t.kind === "ident" && peek(1).kind === "assign") {
      const name = eat();
      eat(); // =
      const e = parseExpr();
      if (!e) return null;
      return {
        type: "assign",
        name: name.value,
        expr: e,
        line: name.line,
        col: name.col,
      };
    }

    errors.push({
      phase: "syntax",
      message: `Instruction inattendue "${t.value || t.kind}"`,
      line: t.line,
      col: t.col,
      length: Math.max(1, t.value.length),
    });
    return null;
  };

  const parseCond = (): Cond | null => {
    const left = parseExpr();
    if (!left) return null;
    const t = peek();
    if (t.kind !== "cmp") {
      errors.push({
        phase: "syntax",
        message: `Comparaison attendue (<, >, <=, >=, ==, !=)`,
        line: t.line,
        col: t.col,
      });
      return null;
    }
    eat();
    const right = parseExpr();
    if (!right) return null;
    return { type: "cmp", op: t.value, left, right, line: t.line, col: t.col };
  };

  const parseExpr = (): Expr | null => {
    let left = parseTerm();
    if (!left) return null;
    while (peek().kind === "op" && (peek().value === "+" || peek().value === "-")) {
      const op = eat();
      const right = parseTerm();
      if (!right) return null;
      left = {
        type: "bin",
        op: op.value,
        left,
        right,
        line: op.line,
        col: op.col,
      };
    }
    return left;
  };

  const parseTerm = (): Expr | null => {
    let left = parseFactor();
    if (!left) return null;
    while (peek().kind === "op" && (peek().value === "*" || peek().value === "/")) {
      const op = eat();
      const right = parseFactor();
      if (!right) return null;
      left = {
        type: "bin",
        op: op.value,
        left,
        right,
        line: op.line,
        col: op.col,
      };
    }
    return left;
  };

  const parseFactor = (): Expr | null => {
    const t = peek();
    if (t.kind === "number") {
      eat();
      return { type: "num", value: parseFloat(t.value), line: t.line, col: t.col };
    }
    if (t.kind === "ident") {
      eat();
      return { type: "var", name: t.value, line: t.line, col: t.col };
    }
    if (t.kind === "lparen") {
      eat();
      const e = parseExpr();
      expect("rparen", ")");
      return e;
    }
    if (t.kind === "op" && t.value === "-") {
      eat();
      const e = parseFactor();
      if (!e) return null;
      return { type: "neg", expr: e, line: t.line, col: t.col };
    }
    errors.push({
      phase: "syntax",
      message: `Expression attendue, trouvé "${t.value || t.kind}"`,
      line: t.line,
      col: t.col,
      length: Math.max(1, t.value.length),
    });
    return null;
  };

  const ast = parseProgram();
  return { ast, errors };
}

// ---------- Sémantique ----------
// Vérifie : variables déclarées avant usage, pas de redéclaration locale,
// types numériques cohérents (notre langage n'a que des nombres).

export function analyze(ast: Stmt[]): Diagnostic[] {
  const errors: Diagnostic[] = [];

  const checkExpr = (e: Expr, scope: Set<string>) => {
    switch (e.type) {
      case "num":
        return;
      case "var":
        if (!scope.has(e.name)) {
          errors.push({
            phase: "semantic",
            message: `Variable "${e.name}" non déclarée`,
            line: e.line,
            col: e.col,
            length: e.name.length,
          });
        }
        return;
      case "neg":
        checkExpr(e.expr, scope);
        return;
      case "bin":
        checkExpr(e.left, scope);
        checkExpr(e.right, scope);
        return;
    }
  };

  const checkStmts = (stmts: Stmt[], scope: Set<string>) => {
    for (const s of stmts) {
      switch (s.type) {
        case "move":
        case "turn":
          checkExpr(s.expr, scope);
          break;
        case "repeat":
          checkExpr(s.count, scope);
          checkStmts(s.body, new Set(scope));
          break;
        case "if":
          checkExpr(s.cond.left, scope);
          checkExpr(s.cond.right, scope);
          checkStmts(s.then, new Set(scope));
          if (s.else) checkStmts(s.else, new Set(scope));
          break;
        case "let":
          checkExpr(s.expr, scope);
          if (scope.has(s.name)) {
            errors.push({
              phase: "semantic",
              message: `Variable "${s.name}" déjà déclarée`,
              line: s.line,
              col: s.col,
              length: s.name.length,
            });
          } else {
            scope.add(s.name);
          }
          break;
        case "assign":
          if (!scope.has(s.name)) {
            errors.push({
              phase: "semantic",
              message: `Variable "${s.name}" non déclarée (utilisez "let")`,
              line: s.line,
              col: s.col,
              length: s.name.length,
            });
          }
          checkExpr(s.expr, scope);
          break;
      }
    }
  };

  checkStmts(ast, new Set());
  return errors;
}

// ---------- Interpréteur (génère des étapes animables) ----------

export type TurtleStep =
  | { kind: "move"; dx: number; dy: number; line: number }
  | { kind: "turn"; deg: number; line: number };

const MAX_STEPS = 5000;

export function interpret(
  ast: Stmt[]
): { steps: TurtleStep[]; errors: Diagnostic[] } {
  const steps: TurtleStep[] = [];
  const errors: Diagnostic[] = [];
  // angle en degrés, 0 = vers le haut (nord), sens horaire pour right.
  let angle = 0;

  const evalExpr = (e: Expr, scope: Map<string, number>): number => {
    switch (e.type) {
      case "num":
        return e.value;
      case "var": {
        const v = scope.get(e.name);
        if (v === undefined) return 0;
        return v;
      }
      case "neg":
        return -evalExpr(e.expr, scope);
      case "bin": {
        const l = evalExpr(e.left, scope);
        const r = evalExpr(e.right, scope);
        switch (e.op) {
          case "+":
            return l + r;
          case "-":
            return l - r;
          case "*":
            return l * r;
          case "/":
            if (r === 0) {
              errors.push({
                phase: "runtime",
                message: "Division par zéro",
                line: e.line,
                col: e.col,
              });
              return 0;
            }
            return l / r;
        }
        return 0;
      }
    }
  };

  const evalCond = (c: Cond, scope: Map<string, number>): boolean => {
    const l = evalExpr(c.left, scope);
    const r = evalExpr(c.right, scope);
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
    return false;
  };

  const run = (stmts: Stmt[], scope: Map<string, number>) => {
    for (const s of stmts) {
      if (steps.length > MAX_STEPS) {
        errors.push({
          phase: "runtime",
          message: `Limite de ${MAX_STEPS} étapes dépassée (boucle infinie ?)`,
          line: s.line,
          col: s.col,
        });
        return;
      }
      switch (s.type) {
        case "move": {
          const dist = evalExpr(s.expr, scope);
          const sign = s.dir === "forward" ? 1 : -1;
          const rad = (angle * Math.PI) / 180;
          // 0° = nord => dx = sin, dy = -cos
          const dx = Math.sin(rad) * dist * sign;
          const dy = -Math.cos(rad) * dist * sign;
          steps.push({ kind: "move", dx, dy, line: s.line });
          break;
        }
        case "turn": {
          const deg = evalExpr(s.expr, scope);
          const delta = s.dir === "right" ? deg : -deg;
          angle = (angle + delta) % 360;
          steps.push({ kind: "turn", deg: delta, line: s.line });
          break;
        }
        case "repeat": {
          const n = Math.floor(evalExpr(s.count, scope));
          for (let i = 0; i < n; i++) {
            run(s.body, new Map(scope));
            if (steps.length > MAX_STEPS) return;
          }
          break;
        }
        case "if": {
          if (evalCond(s.cond, scope)) run(s.then, new Map(scope));
          else if (s.else) run(s.else, new Map(scope));
          break;
        }
        case "let":
          scope.set(s.name, evalExpr(s.expr, scope));
          break;
        case "assign":
          scope.set(s.name, evalExpr(s.expr, scope));
          break;
      }
    }
  };

  run(ast, new Map());
  return { steps, errors };
}

// ---------- Point d'entrée global ----------

export interface CompileResult {
  steps: TurtleStep[];
  diagnostics: Diagnostic[];
  ok: boolean;
}

export function compile(src: string): CompileResult {
  const { tokens, errors: lexErrs } = tokenize(src);
  if (lexErrs.length) {
    return { steps: [], diagnostics: lexErrs, ok: false };
  }
  const { ast, errors: synErrs } = parse(tokens);
  if (synErrs.length) {
    return { steps: [], diagnostics: synErrs, ok: false };
  }
  const semErrs = analyze(ast);
  if (semErrs.length) {
    return { steps: [], diagnostics: semErrs, ok: false };
  }
  const { steps, errors: rtErrs } = interpret(ast);
  return { steps, diagnostics: rtErrs, ok: rtErrs.length === 0 };
}
