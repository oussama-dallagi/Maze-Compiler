// =====================================================================
// Types partagés du compilateur (pipeline style Flex/Bison en TypeScript)
// =====================================================================

export enum TokenType {
  // Mots-clés de structure
  LET = "LET",
  REPEAT = "REPEAT",
  IF = "IF",
  ELSE = "ELSE",
  FUNC = "FUNC",
  RETURN = "RETURN",
  TAB = "TAB",

  // Commandes tortue
  FORWARD = "FORWARD",
  BACKWARD = "BACKWARD",
  LEFT = "LEFT",
  RIGHT = "RIGHT",
  COLOR = "COLOR",
  PENUP = "PENUP",
  PENDOWN = "PENDOWN",
  WIDTH = "WIDTH",
  GOTO = "GOTO",
  CLEAR = "CLEAR",
  SPEED = "SPEED",

  // Fonctions intégrées (capteurs / utilitaires)
  RANDOM = "RANDOM",
  ISWALL = "ISWALL",

  // Littéraux
  NUMBER = "NUMBER",
  STRING = "STRING",
  IDENTIFIER = "IDENTIFIER",

  // Symboles
  EQUALS = "EQUALS", // =
  PLUS = "PLUS",
  MINUS = "MINUS",
  MULTIPLY = "MULTIPLY",
  DIVIDE = "DIVIDE",
  LPAREN = "LPAREN",
  RPAREN = "RPAREN",
  LBRACE = "LBRACE",
  RBRACE = "RBRACE",
  COMMA = "COMMA",
  SEMI = "SEMI",
  GT = "GT",
  LT = "LT",
  GTE = "GTE",
  LTE = "LTE",
  EQEQ = "EQEQ",
  NEQ = "NEQ",
  EOF = "EOF",
}

export interface Token {
  type: TokenType;
  value: string;
  line: number;
  column: number;
  length: number;
}

export type Phase = "Lexical" | "Syntax" | "Semantic" | "Runtime";

export interface CompilerError {
  message: string;
  line: number;
  column: number;
  length?: number;
  type: Phase;
}

// ---------- AST ----------

export type Expr =
  | { kind: "Num"; value: number; line: number; column: number }
  | { kind: "Str"; value: string; line: number; column: number }
  | { kind: "Var"; name: string; line: number; column: number }
  | {
      kind: "Bin";
      op: "+" | "-" | "*" | "/";
      left: Expr;
      right: Expr;
      line: number;
      column: number;
    }
  | { kind: "Neg"; expr: Expr; line: number; column: number }
  | {
      kind: "Call";
      callee: string;
      args: Expr[];
      line: number;
      column: number;
    };

export type CmpOp = "<" | ">" | "<=" | ">=" | "==" | "!=";

export interface Cond {
  kind: "Cmp";
  op: CmpOp;
  left: Expr;
  right: Expr;
  line: number;
  column: number;
}

export type ColorTarget = "L" | "P";

export type Stmt =
  | {
      kind: "Move";
      dir: "forward" | "back";
      expr: Expr;
      line: number;
      column: number;
    }
  | {
      kind: "Turn";
      dir: "right" | "left";
      expr: Expr;
      line: number;
      column: number;
    }
  | {
      kind: "Color";
      target: ColorTarget;
      expr: Expr;
      line: number;
      column: number;
    }
  | { kind: "Width"; expr: Expr; line: number; column: number }
  | { kind: "Speed"; expr: Expr; line: number; column: number }
  | { kind: "PenUp"; line: number; column: number }
  | { kind: "PenDown"; line: number; column: number }
  | { kind: "Clear"; line: number; column: number }
  | {
      kind: "Goto";
      x: Expr;
      y: Expr;
      line: number;
      column: number;
    }
  | {
      kind: "Repeat";
      count: Expr;
      body: Stmt[];
      line: number;
      column: number;
    }
  | {
      kind: "If";
      cond: Cond;
      then: Stmt[];
      else?: Stmt[];
      line: number;
      column: number;
    }
  | { kind: "Let"; name: string; expr: Expr; line: number; column: number }
  | { kind: "Assign"; name: string; expr: Expr; line: number; column: number }
  | {
      kind: "Func";
      name: string;
      params: string[];
      body: Stmt[];
      line: number;
      column: number;
    }
  | { kind: "Return"; expr?: Expr; line: number; column: number }
  | {
      // tab(n) = { {seq1}, {seq2}, ... }   — déclaration
      kind: "TabDecl";
      size: number;
      sequences: Stmt[][];
      line: number;
      column: number;
    }
  | {
      // tab(i);  — exécute la i-ème séquence (1-based)
      kind: "TabCall";
      index: Expr;
      line: number;
      column: number;
    }
  | { kind: "ExprStmt"; expr: Expr; line: number; column: number };

// ---------- Étapes produites par l'interpréteur ----------

export type TurtleStep =
  | { kind: "move"; dx: number; dy: number; pen: boolean; line: number }
  | { kind: "turn"; deg: number; line: number }
  | {
      kind: "goto";
      x: number;
      y: number;
      pen: boolean;
      line: number;
    }
  | { kind: "pen"; down: boolean; line: number }
  | {
      kind: "color";
      target: ColorTarget;
      color: string;
      line: number;
    }
  | { kind: "width"; width: number; line: number }
  | { kind: "speed"; speed: number; line: number }
  | { kind: "clear"; line: number };

// ---------- Adaptateur vers l'ancien format Diagnostic (UI) ----------

export interface Diagnostic {
  phase: "lexical" | "syntax" | "semantic" | "runtime";
  message: string;
  line: number;
  col: number;
  length?: number;
}

export function toDiagnostic(e: CompilerError): Diagnostic {
  const phaseMap: Record<Phase, Diagnostic["phase"]> = {
    Lexical: "lexical",
    Syntax: "syntax",
    Semantic: "semantic",
    Runtime: "runtime",
  };
  return {
    phase: phaseMap[e.type],
    message: e.message,
    line: e.line,
    col: e.column,
    length: e.length,
  };
}

export const KEYWORDS: Record<string, TokenType> = {
  let: TokenType.LET,
  repeat: TokenType.REPEAT,
  if: TokenType.IF,
  else: TokenType.ELSE,
  func: TokenType.FUNC,
  return: TokenType.RETURN,
  tab: TokenType.TAB,
  forward: TokenType.FORWARD,
  fd: TokenType.FORWARD,
  back: TokenType.BACKWARD,
  backward: TokenType.BACKWARD,
  bk: TokenType.BACKWARD,
  left: TokenType.LEFT,
  lt: TokenType.LEFT,
  right: TokenType.RIGHT,
  rt: TokenType.RIGHT,
  color: TokenType.COLOR,
  penup: TokenType.PENUP,
  pu: TokenType.PENUP,
  pendown: TokenType.PENDOWN,
  pd: TokenType.PENDOWN,
  width: TokenType.WIDTH,
  goto: TokenType.GOTO,
  clear: TokenType.CLEAR,
  speed: TokenType.SPEED,
  random: TokenType.RANDOM,
  isWall: TokenType.ISWALL,
  iswall: TokenType.ISWALL,
};
