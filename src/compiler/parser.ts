// =====================================================================
// Analyse syntaxique (rôle de Bison) — version STRICTE
// Toute instruction doit avoir des parenthèses (args) et finir par ';'.
// Ajoute le support des tableaux indexés :
//   tab(n) = { { ...stmts; }, { ...stmts; }, ... };
//   tab(i);    // exécute la i-ème séquence (1-based)
// =====================================================================

import {
  ColorTarget,
  Cond,
  CompilerError,
  Expr,
  Stmt,
  Token,
  TokenType,
} from "./types";

export class Parser {
  private tokens: Token[];
  private pos = 0;
  private errors: CompilerError[] = [];

  constructor(tokens: Token[]) {
    this.tokens = tokens;
  }

  public parse(): { ast: Stmt[]; errors: CompilerError[] } {
    const stmts: Stmt[] = [];
    while (!this.isEnd()) {
      const before = this.pos;
      const s = this.parseStatement();
      if (s) stmts.push(s);
      else if (this.pos === before) {
        this.advance();
        this.synchronize();
      }
    }
    return { ast: stmts, errors: this.errors };
  }

  // ---------- Statements ----------

  /**
   * Parse une seule instruction (toujours terminée par ';' sauf blocs).
   */
  private parseStatement(): Stmt | null {
    const t = this.peek();
    switch (t.type) {
      case TokenType.FORWARD:
      case TokenType.BACKWARD: {
        this.advance();
        const e = this.parseParenExpr();
        if (!e) return null;
        if (!this.expectSemi()) return null;
        return {
          kind: "Move",
          dir: t.type === TokenType.FORWARD ? "forward" : "back",
          expr: e,
          line: t.line,
          column: t.column,
        };
      }
      case TokenType.LEFT:
      case TokenType.RIGHT: {
        this.advance();
        const e = this.parseParenExpr();
        if (!e) return null;
        if (!this.expectSemi()) return null;
        return {
          kind: "Turn",
          dir: t.type === TokenType.LEFT ? "left" : "right",
          expr: e,
          line: t.line,
          column: t.column,
        };
      }
      case TokenType.COLOR: {
        this.advance();
        // color("L"|"P", "#hex");
        if (!this.expect(TokenType.LPAREN, "(")) return null;
        const targetTok = this.peek();
        if (targetTok.type !== TokenType.STRING) {
          this.errors.push({
            type: "Syntax",
            message: 'color attend une cible "L" ou "P" entre guillemets',
            line: targetTok.line,
            column: targetTok.column,
            length: Math.max(1, targetTok.length),
          });
          return null;
        }
        this.advance();
        const tgt = targetTok.value.toUpperCase();
        if (tgt !== "L" && tgt !== "P") {
          this.errors.push({
            type: "Syntax",
            message: `Cible color invalide "${targetTok.value}" (attendu "L" ou "P")`,
            line: targetTok.line,
            column: targetTok.column,
            length: Math.max(1, targetTok.length),
          });
          return null;
        }
        if (!this.expect(TokenType.COMMA, ",")) return null;
        const colorExpr = this.parseExpr();
        if (!colorExpr) return null;
        if (!this.expect(TokenType.RPAREN, ")")) return null;
        if (!this.expectSemi()) return null;
        return {
          kind: "Color",
          target: tgt as ColorTarget,
          expr: colorExpr,
          line: t.line,
          column: t.column,
        };
      }
      case TokenType.WIDTH: {
        this.advance();
        const e = this.parseParenExpr();
        if (!e) return null;
        if (!this.expectSemi()) return null;
        return { kind: "Width", expr: e, line: t.line, column: t.column };
      }
      case TokenType.SPEED: {
        this.advance();
        const e = this.parseParenExpr();
        if (!e) return null;
        if (!this.expectSemi()) return null;
        return { kind: "Speed", expr: e, line: t.line, column: t.column };
      }
      case TokenType.PENUP: {
        this.advance();
        if (!this.expectEmptyParens()) return null;
        if (!this.expectSemi()) return null;
        return { kind: "PenUp", line: t.line, column: t.column };
      }
      case TokenType.PENDOWN: {
        this.advance();
        if (!this.expectEmptyParens()) return null;
        if (!this.expectSemi()) return null;
        return { kind: "PenDown", line: t.line, column: t.column };
      }
      case TokenType.CLEAR: {
        this.advance();
        if (!this.expectEmptyParens()) return null;
        if (!this.expectSemi()) return null;
        return { kind: "Clear", line: t.line, column: t.column };
      }
      case TokenType.GOTO: {
        this.advance();
        if (!this.expect(TokenType.LPAREN, "(")) return null;
        const x = this.parseExpr();
        if (!x) return null;
        if (!this.expect(TokenType.COMMA, ",")) return null;
        const y = this.parseExpr();
        if (!y) return null;
        if (!this.expect(TokenType.RPAREN, ")")) return null;
        if (!this.expectSemi()) return null;
        return { kind: "Goto", x, y, line: t.line, column: t.column };
      }
      case TokenType.REPEAT: {
        this.advance();
        const c = this.parseParenExpr();
        if (!c) return null;
        const body = this.parseBlock();
        return {
          kind: "Repeat",
          count: c,
          body,
          line: t.line,
          column: t.column,
        };
      }
      case TokenType.IF: {
        this.advance();
        if (!this.expect(TokenType.LPAREN, "(")) return null;
        const cond = this.parseCond();
        if (!cond) return null;
        if (!this.expect(TokenType.RPAREN, ")")) return null;
        const thenB = this.parseBlock();
        let elseB: Stmt[] | undefined;
        if (this.peek().type === TokenType.ELSE) {
          this.advance();
          elseB = this.parseBlock();
        }
        return {
          kind: "If",
          cond,
          then: thenB,
          else: elseB,
          line: t.line,
          column: t.column,
        };
      }
      case TokenType.LET: {
        this.advance();
        const name = this.expect(TokenType.IDENTIFIER, "identifiant");
        if (!name) return null;
        this.expect(TokenType.EQUALS, "=");
        const e = this.parseExpr();
        if (!e) return null;
        if (!this.expectSemi()) return null;
        return {
          kind: "Let",
          name: name.value,
          expr: e,
          line: t.line,
          column: t.column,
        };
      }
      case TokenType.FUNC: {
        this.advance();
        const name = this.expect(TokenType.IDENTIFIER, "nom de fonction");
        if (!name) return null;
        this.expect(TokenType.LPAREN, "(");
        const params: string[] = [];
        if (this.peek().type !== TokenType.RPAREN) {
          while (true) {
            const p = this.expect(TokenType.IDENTIFIER, "paramètre");
            if (p) params.push(p.value);
            if (this.peek().type !== TokenType.COMMA) break;
            this.advance();
          }
        }
        this.expect(TokenType.RPAREN, ")");
        const body = this.parseBlock();
        return {
          kind: "Func",
          name: name.value,
          params,
          body,
          line: t.line,
          column: t.column,
        };
      }
      case TokenType.RETURN: {
        this.advance();
        let e: Expr | undefined;
        if (this.peek().type !== TokenType.SEMI) {
          const parsed = this.parseExpr();
          if (parsed) e = parsed;
        }
        if (!this.expectSemi()) return null;
        return { kind: "Return", expr: e, line: t.line, column: t.column };
      }
      case TokenType.TAB: {
        return this.parseTab();
      }
      case TokenType.IDENTIFIER: {
        // Affectation : IDENT = expr ;
        if (this.peek(1).type === TokenType.EQUALS) {
          const name = this.advance();
          this.advance(); // =
          const e = this.parseExpr();
          if (!e) return null;
          if (!this.expectSemi()) return null;
          return {
            kind: "Assign",
            name: name.value,
            expr: e,
            line: name.line,
            column: name.column,
          };
        }
        // Sinon, expression-statement (appel de fonction utilisateur) ;
        const expr = this.parseExpr();
        if (!expr) return null;
        if (!this.expectSemi()) return null;
        return {
          kind: "ExprStmt",
          expr,
          line: t.line,
          column: t.column,
        };
      }
      default:
        this.errors.push({
          type: "Syntax",
          message: `Instruction inattendue "${t.value || t.type}"`,
          line: t.line,
          column: t.column,
          length: Math.max(1, t.length),
        });
        return null;
    }
  }

  /**
   * Parse soit une déclaration `tab(n) = { {seq}, {seq} };`
   * soit un appel `tab(i);`.
   * On distingue en regardant après la `)` : si on a `=` -> déclaration.
   */
  private parseTab(): Stmt | null {
    const tabTok = this.advance(); // 'tab'
    if (!this.expect(TokenType.LPAREN, "(")) return null;
    const inner = this.parseExpr();
    if (!inner) return null;
    if (!this.expect(TokenType.RPAREN, ")")) return null;

    if (this.peek().type === TokenType.EQUALS) {
      // Déclaration
      this.advance(); // =
      if (inner.kind !== "Num" || !Number.isInteger(inner.value) || inner.value <= 0) {
        this.errors.push({
          type: "Syntax",
          message: "tab(n) attend un entier positif comme taille",
          line: tabTok.line,
          column: tabTok.column,
          length: 3,
        });
        return null;
      }
      const size = inner.value;
      if (!this.expect(TokenType.LBRACE, "{")) return null;
      const sequences: Stmt[][] = [];
      if (this.peek().type !== TokenType.RBRACE) {
        while (true) {
          const seq = this.parseBlock(); // { stmts; }
          sequences.push(seq);
          if (this.peek().type !== TokenType.COMMA) break;
          this.advance();
        }
      }
      if (!this.expect(TokenType.RBRACE, "}")) return null;
      if (!this.expectSemi()) return null;
      if (sequences.length !== size) {
        this.errors.push({
          type: "Semantic",
          message: `tab(${size}) attend ${size} séquence(s), trouvé ${sequences.length}`,
          line: tabTok.line,
          column: tabTok.column,
          length: 3,
        });
      }
      return {
        kind: "TabDecl",
        size,
        sequences,
        line: tabTok.line,
        column: tabTok.column,
      };
    }
    // Appel : tab(i);
    if (!this.expectSemi()) return null;
    return {
      kind: "TabCall",
      index: inner,
      line: tabTok.line,
      column: tabTok.column,
    };
  }

  private parseBlock(): Stmt[] {
    this.expect(TokenType.LBRACE, "{");
    const stmts: Stmt[] = [];
    while (
      this.peek().type !== TokenType.RBRACE &&
      this.peek().type !== TokenType.EOF
    ) {
      const before = this.pos;
      const s = this.parseStatement();
      if (s) stmts.push(s);
      else if (this.pos === before) {
        this.advance();
        this.synchronize();
      }
    }
    this.expect(TokenType.RBRACE, "}");
    return stmts;
  }

  /** Parse `( expr )` — utilisée pour les commandes 1-arg. */
  private parseParenExpr(): Expr | null {
    if (!this.expect(TokenType.LPAREN, "(")) return null;
    const e = this.parseExpr();
    if (!e) return null;
    if (!this.expect(TokenType.RPAREN, ")")) return null;
    return e;
  }

  /** Parse `()` strictement vide. */
  private expectEmptyParens(): boolean {
    if (!this.expect(TokenType.LPAREN, "(")) return false;
    if (this.peek().type !== TokenType.RPAREN) {
      const t = this.peek();
      this.errors.push({
        type: "Syntax",
        message: "Cette commande n'accepte pas d'argument",
        line: t.line,
        column: t.column,
        length: Math.max(1, t.length),
      });
      return false;
    }
    this.advance();
    return true;
  }

  private expectSemi(): boolean {
    return !!this.expect(TokenType.SEMI, ";");
  }

  private parseCond(): Cond | null {
    const left = this.parseExpr();
    if (!left) return null;
    const t = this.peek();
    const cmpMap: Partial<Record<TokenType, Cond["op"]>> = {
      [TokenType.LT]: "<",
      [TokenType.GT]: ">",
      [TokenType.LTE]: "<=",
      [TokenType.GTE]: ">=",
      [TokenType.EQEQ]: "==",
      [TokenType.NEQ]: "!=",
    };
    const op = cmpMap[t.type];
    if (!op) {
      this.errors.push({
        type: "Syntax",
        message: "Comparaison attendue (<, >, <=, >=, ==, !=)",
        line: t.line,
        column: t.column,
        length: Math.max(1, t.length),
      });
      return null;
    }
    this.advance();
    const right = this.parseExpr();
    if (!right) return null;
    return {
      kind: "Cmp",
      op,
      left,
      right,
      line: t.line,
      column: t.column,
    };
  }

  // ---------- Expressions ----------

  private parseExpr(): Expr | null {
    let left = this.parseTerm();
    if (!left) return null;
    while (
      this.peek().type === TokenType.PLUS ||
      this.peek().type === TokenType.MINUS
    ) {
      const op = this.advance();
      const right = this.parseTerm();
      if (!right) return null;
      left = {
        kind: "Bin",
        op: op.value as "+" | "-",
        left,
        right,
        line: op.line,
        column: op.column,
      };
    }
    return left;
  }

  private parseTerm(): Expr | null {
    let left = this.parseFactor();
    if (!left) return null;
    while (
      this.peek().type === TokenType.MULTIPLY ||
      this.peek().type === TokenType.DIVIDE
    ) {
      const op = this.advance();
      const right = this.parseFactor();
      if (!right) return null;
      left = {
        kind: "Bin",
        op: op.value as "*" | "/",
        left,
        right,
        line: op.line,
        column: op.column,
      };
    }
    return left;
  }

  private parseFactor(): Expr | null {
    const t = this.peek();
    if (t.type === TokenType.NUMBER) {
      this.advance();
      return {
        kind: "Num",
        value: parseFloat(t.value),
        line: t.line,
        column: t.column,
      };
    }
    if (t.type === TokenType.STRING) {
      this.advance();
      return { kind: "Str", value: t.value, line: t.line, column: t.column };
    }
    if (
      t.type === TokenType.IDENTIFIER ||
      t.type === TokenType.RANDOM ||
      t.type === TokenType.ISWALL
    ) {
      this.advance();
      // Appel de fonction si suivi de (
      if (this.peek().type === TokenType.LPAREN) {
        this.advance();
        const args: Expr[] = [];
        if (this.peek().type !== TokenType.RPAREN) {
          while (true) {
            const a = this.parseExpr();
            if (a) args.push(a);
            if (this.peek().type !== TokenType.COMMA) break;
            this.advance();
          }
        }
        this.expect(TokenType.RPAREN, ")");
        return {
          kind: "Call",
          callee: t.value,
          args,
          line: t.line,
          column: t.column,
        };
      }
      return { kind: "Var", name: t.value, line: t.line, column: t.column };
    }
    if (t.type === TokenType.LPAREN) {
      this.advance();
      const e = this.parseExpr();
      this.expect(TokenType.RPAREN, ")");
      return e;
    }
    if (t.type === TokenType.MINUS) {
      this.advance();
      const e = this.parseFactor();
      if (!e) return null;
      return { kind: "Neg", expr: e, line: t.line, column: t.column };
    }
    this.errors.push({
      type: "Syntax",
      message: `Expression attendue, trouvé "${t.value || t.type}"`,
      line: t.line,
      column: t.column,
      length: Math.max(1, t.length),
    });
    return null;
  }

  // ---------- Helpers ----------

  private peek(offset = 0): Token {
    return this.tokens[this.pos + offset];
  }

  private advance(): Token {
    return this.tokens[this.pos++];
  }

  private isEnd(): boolean {
    return this.peek().type === TokenType.EOF;
  }

  private expect(type: TokenType, label: string): Token | null {
    const t = this.peek();
    if (t.type === type) return this.advance();
    this.errors.push({
      type: "Syntax",
      message: `Attendu ${label}, trouvé "${t.value || t.type}"`,
      line: t.line,
      column: t.column,
      length: Math.max(1, t.length),
    });
    return null;
  }

  private isStatementStart(t: TokenType): boolean {
    return [
      TokenType.FORWARD,
      TokenType.BACKWARD,
      TokenType.LEFT,
      TokenType.RIGHT,
      TokenType.COLOR,
      TokenType.WIDTH,
      TokenType.SPEED,
      TokenType.PENUP,
      TokenType.PENDOWN,
      TokenType.CLEAR,
      TokenType.GOTO,
      TokenType.REPEAT,
      TokenType.IF,
      TokenType.LET,
      TokenType.FUNC,
      TokenType.RETURN,
      TokenType.TAB,
    ].includes(t);
  }

  private synchronize(): void {
    while (!this.isEnd()) {
      const t = this.peek();
      if (t.type === TokenType.RBRACE) return;
      if (t.type === TokenType.SEMI) {
        this.advance();
        return;
      }
      if (this.isStatementStart(t.type)) return;
      this.advance();
    }
  }
}
