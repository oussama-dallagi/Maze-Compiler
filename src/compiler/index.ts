// =====================================================================
// Point d'entrée du compilateur : orchestre lex / parse / semantic / interp
// et expose une API stable pour l'UI :
//   compile(src) -> { steps, diagnostics, ok }
//   debugCompile(src) -> { tokens, ast, variables, diagnostics }
// =====================================================================

import { Interpreter, InterpretContext } from "./interpreter";
import { Lexer } from "./lexer";
import { Parser } from "./parser";
import { SemanticAnalyzer } from "./semantic";
import {
  CompilerError,
  Diagnostic,
  Stmt,
  Token,
  TurtleStep,
  toDiagnostic,
} from "./types";

export interface CompileResult {
  steps: TurtleStep[];
  diagnostics: Diagnostic[];
  ok: boolean;
}

export function compile(
  src: string,
  ctx: InterpretContext = {}
): CompileResult {
  const lex = new Lexer(src);
  const { tokens, errors: lexErrs } = lex.tokenize();
  if (lexErrs.length) {
    return { steps: [], diagnostics: lexErrs.map(toDiagnostic), ok: false };
  }

  const parser = new Parser(tokens);
  const { ast, errors: synErrs } = parser.parse();
  if (synErrs.length) {
    return { steps: [], diagnostics: synErrs.map(toDiagnostic), ok: false };
  }

  const sem = new SemanticAnalyzer();
  const semErrs = sem.analyze(ast);
  if (semErrs.length) {
    return { steps: [], diagnostics: semErrs.map(toDiagnostic), ok: false };
  }

  const interp = new Interpreter(ctx);
  const { steps, errors: rtErrs } = interp.run(ast);

  const all: CompilerError[] = [...rtErrs];
  return {
    steps,
    diagnostics: all.map(toDiagnostic),
    ok: rtErrs.length === 0,
  };
}

export interface DebugVariable {
  name: string;
  expr: string;
  line: number;
  scope: string; // "global" ou nom de la fonction
}

export interface DebugResult {
  tokens: Token[];
  ast: Stmt[];
  variables: DebugVariable[];
  diagnostics: Diagnostic[];
}

/** Représentation textuelle compacte d'une expression. */
function exprToStr(e: any): string {
  if (!e) return "";
  switch (e.kind) {
    case "Num":
      return String(e.value);
    case "Str":
      return JSON.stringify(e.value);
    case "Var":
      return e.name;
    case "Neg":
      return `-${exprToStr(e.expr)}`;
    case "Bin":
      return `(${exprToStr(e.left)} ${e.op} ${exprToStr(e.right)})`;
    case "Call":
      return `${e.callee}(${(e.args || []).map(exprToStr).join(", ")})`;
    default:
      return "?";
  }
}

function collectVars(
  stmts: Stmt[],
  scope: string,
  out: DebugVariable[]
): void {
  for (const s of stmts) {
    switch (s.kind) {
      case "Let":
        out.push({
          name: s.name,
          expr: exprToStr(s.expr),
          line: s.line,
          scope,
        });
        break;
      case "Func":
        for (const p of s.params) {
          out.push({
            name: p,
            expr: "<paramètre>",
            line: s.line,
            scope: s.name,
          });
        }
        collectVars(s.body, s.name, out);
        break;
      case "Repeat":
      case "While":
        collectVars(s.body, scope, out);
        break;
      case "If":
        collectVars(s.then, scope, out);
        if (s.else) collectVars(s.else, scope, out);
        break;
      case "TabDecl":
        for (const seq of s.sequences) collectVars(seq, scope, out);
        break;
    }
  }
}

export function debugCompile(src: string): DebugResult {
  const lex = new Lexer(src);
  const { tokens, errors: lexErrs } = lex.tokenize();

  const diagnostics: Diagnostic[] = lexErrs.map(toDiagnostic);
  let ast: Stmt[] = [];

  if (!lexErrs.length) {
    const parser = new Parser(tokens);
    const r = parser.parse();
    ast = r.ast;
    diagnostics.push(...r.errors.map(toDiagnostic));

    if (!r.errors.length) {
      const sem = new SemanticAnalyzer();
      const semErrs = sem.analyze(ast);
      diagnostics.push(...semErrs.map(toDiagnostic));
    }
  }

  const variables: DebugVariable[] = [];
  collectVars(ast, "global", variables);

  return { tokens, ast, variables, diagnostics };
}

export type { TurtleStep, Diagnostic, InterpretContext, Token, Stmt };
