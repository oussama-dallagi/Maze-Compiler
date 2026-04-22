// =====================================================================
// Analyse lexicale (rôle de Flex)
// Transforme le code source en flux de tokens.
// =====================================================================

import { CompilerError, KEYWORDS, Token, TokenType } from "./types";

export class Lexer {
  private input: string;
  private pos = 0;
  private line = 1;
  private column = 1;

  constructor(input: string) {
    this.input = input;
  }

  public tokenize(): { tokens: Token[]; errors: CompilerError[] } {
    const tokens: Token[] = [];
    const errors: CompilerError[] = [];

    while (this.pos < this.input.length) {
      const ch = this.peek();

      // Espaces
      if (ch === " " || ch === "\t" || ch === "\r" || ch === "\n") {
        this.advance();
        continue;
      }

      // Commentaires // ...
      if (ch === "/" && this.peek(1) === "/") {
        while (this.pos < this.input.length && this.peek() !== "\n") this.advance();
        continue;
      }

      const startLine = this.line;
      const startCol = this.column;
      const startPos = this.pos;

      // Nombres
      if (/[0-9]/.test(ch)) {
        let num = "";
        while (this.pos < this.input.length && /[0-9.]/.test(this.peek())) {
          num += this.advance();
        }
        if ((num.match(/\./g) || []).length > 1) {
          errors.push({
            type: "Lexical",
            message: `Nombre invalide "${num}"`,
            line: startLine,
            column: startCol,
            length: num.length,
          });
        }
        tokens.push({
          type: TokenType.NUMBER,
          value: num,
          line: startLine,
          column: startCol,
          length: this.pos - startPos,
        });
        continue;
      }

      // Strings "..."
      if (ch === '"' || ch === "'") {
        const quote = this.advance();
        let str = "";
        while (this.pos < this.input.length && this.peek() !== quote) {
          if (this.peek() === "\n") break;
          str += this.advance();
        }
        if (this.peek() !== quote) {
          errors.push({
            type: "Lexical",
            message: "Chaîne non terminée",
            line: startLine,
            column: startCol,
            length: this.pos - startPos,
          });
        } else {
          this.advance(); // ferme la quote
        }
        tokens.push({
          type: TokenType.STRING,
          value: str,
          line: startLine,
          column: startCol,
          length: this.pos - startPos,
        });
        continue;
      }

      // Identifiants / mots-clés
      if (/[A-Za-z_]/.test(ch)) {
        let id = "";
        while (this.pos < this.input.length && /[A-Za-z0-9_]/.test(this.peek())) {
          id += this.advance();
        }
        const kw = KEYWORDS[id];
        tokens.push({
          type: kw ?? TokenType.IDENTIFIER,
          value: id,
          line: startLine,
          column: startCol,
          length: id.length,
        });
        continue;
      }

      // Symboles simples
      const single: Record<string, TokenType> = {
        "{": TokenType.LBRACE,
        "}": TokenType.RBRACE,
        "(": TokenType.LPAREN,
        ")": TokenType.RPAREN,
        ",": TokenType.COMMA,
        ";": TokenType.SEMI,
        "+": TokenType.PLUS,
        "-": TokenType.MINUS,
        "*": TokenType.MULTIPLY,
        "/": TokenType.DIVIDE,
      };
      if (single[ch] !== undefined) {
        this.advance();
        tokens.push({
          type: single[ch],
          value: ch,
          line: startLine,
          column: startCol,
          length: 1,
        });
        continue;
      }

      // Comparateurs et =
      if ("<>=!".includes(ch)) {
        let op = this.advance();
        if (this.peek() === "=") op += this.advance();
        const map: Record<string, TokenType> = {
          "=": TokenType.EQUALS,
          "==": TokenType.EQEQ,
          "!=": TokenType.NEQ,
          "<": TokenType.LT,
          ">": TokenType.GT,
          "<=": TokenType.LTE,
          ">=": TokenType.GTE,
        };
        if (map[op] !== undefined) {
          tokens.push({
            type: map[op],
            value: op,
            line: startLine,
            column: startCol,
            length: op.length,
          });
        } else {
          errors.push({
            type: "Lexical",
            message: `Opérateur inconnu "${op}"`,
            line: startLine,
            column: startCol,
            length: op.length,
          });
        }
        continue;
      }

      // Caractère inattendu
      const bad = this.advance();
      errors.push({
        type: "Lexical",
        message: `Caractère inattendu "${bad}"`,
        line: startLine,
        column: startCol,
        length: 1,
      });
    }

    tokens.push({
      type: TokenType.EOF,
      value: "",
      line: this.line,
      column: this.column,
      length: 0,
    });
    return { tokens, errors };
  }

  private peek(offset = 0): string {
    return this.input[this.pos + offset];
  }

  private advance(): string {
    const ch = this.input[this.pos++];
    if (ch === "\n") {
      this.line++;
      this.column = 1;
    } else {
      this.column++;
    }
    return ch;
  }
}
