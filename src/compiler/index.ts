// =====================================================================
// Point d'entrée du compilateur : orchestre lex / parse / semantic / interp
// et expose une API stable pour l'UI :
//   compile(src) -> { steps, diagnostics, ok }
// =====================================================================

import { Interpreter, InterpretContext } from "./interpreter";
import { Lexer } from "./lexer";
import { Parser } from "./parser";
import { SemanticAnalyzer } from "./semantic";
import {
  CompilerError,
  Diagnostic,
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
  // 1. Lexical
  const lex = new Lexer(src);
  const { tokens, errors: lexErrs } = lex.tokenize();
  if (lexErrs.length) {
    return {
      steps: [],
      diagnostics: lexErrs.map(toDiagnostic),
      ok: false,
    };
  }

  // 2. Syntax
  const parser = new Parser(tokens);
  const { ast, errors: synErrs } = parser.parse();
  if (synErrs.length) {
    return {
      steps: [],
      diagnostics: synErrs.map(toDiagnostic),
      ok: false,
    };
  }

  // 3. Semantic
  const sem = new SemanticAnalyzer();
  const semErrs = sem.analyze(ast);
  if (semErrs.length) {
    return {
      steps: [],
      diagnostics: semErrs.map(toDiagnostic),
      ok: false,
    };
  }

  // 4. Interpret
  const interp = new Interpreter(ctx);
  const { steps, errors: rtErrs } = interp.run(ast);

  const all: CompilerError[] = [...rtErrs];
  return {
    steps,
    diagnostics: all.map(toDiagnostic),
    ok: rtErrs.length === 0,
  };
}

export type { TurtleStep, Diagnostic, InterpretContext };
