/**
 * Phase 1: Lexical Analyzer (hand-written DFA scanner).
 *
 * Reads the source one character at a time and groups characters into tokens.
 * Each branch of `scanToken` is one state of the DFA described in
 * docs/lexer-dfa.md. No regular expressions and no lexer generators are used.
 *
 * Error policy: on a bad character or malformed lexeme the lexer reports a
 * Diagnostic, emits one ERROR token for it, and keeps scanning. So one run
 * finds every lexical error in the file.
 *
 * Positions: `line` and `column` are 1-based. A column counts UTF-16 code
 * units (a tab counts as one column), which matches the editor's columns.
 */
import { createDiagnostic, type Diagnostic } from "../diagnostics/diagnostic";
import {
  LEX_INVALID_CHARACTER,
  LEX_INVALID_IDENTIFIER,
  LEX_LONE_AMPERSAND_OR_PIPE,
  LEX_MALFORMED_NUMBER,
  LEX_UNTERMINATED_COMMENT,
} from "../diagnostics/errorCodes";
import { describeCharacter, isDigit, isIdentifierPart, isIdentifierStart } from "./characters";
import { KEYWORDS, type Token, type TokenType } from "./tokenTypes";

/** Output of Phase 1: the token stream (always ends with EOF) plus lexical errors. */
export interface LexResult {
  tokens: Token[];
  errors: Diagnostic[];
}

/**
 * Converts source text into tokens. This is the entry point of Phase 1.
 * It never throws: problems are returned in `errors`.
 */
export function tokenize(source: string): LexResult {
  return new Lexer(source).scanAll();
}

/** The scanner. One instance scans one source string. */
class Lexer {
  private readonly source: string;
  private readonly tokens: Token[] = [];
  private readonly errors: Diagnostic[] = [];

  /** Index of the next unread character. */
  private position = 0;
  /** Line and column of the next unread character. */
  private line = 1;
  private column = 1;

  /** Where the token currently being scanned started. */
  private tokenStartPosition = 0;
  private tokenStartLine = 1;
  private tokenStartColumn = 1;

  constructor(source: string) {
    this.source = source;
  }

  /** Main loop: scan tokens until the input is used up, then add EOF. */
  scanAll(): LexResult {
    while (!this.isAtEnd()) {
      this.scanToken();
    }
    this.tokens.push({ type: "EOF", lexeme: "", line: this.line, column: this.column });
    return { tokens: this.tokens, errors: this.errors };
  }

  // ---------------------------------------------------------------------------
  // Character helpers
  // ---------------------------------------------------------------------------

  private isAtEnd(): boolean {
    return this.position >= this.source.length;
  }

  /** Looks at the next unread character without consuming it ("" at end of input). */
  private peek(): string {
    return this.source.charAt(this.position);
  }

  /** Looks one character past `peek()` (two-character lookahead). */
  private peekNext(): string {
    return this.source.charAt(this.position + 1);
  }

  /** Consumes one character and updates line/column. A newline starts a new line. */
  private advance(): string {
    const ch = this.source.charAt(this.position);
    this.position++;
    if (ch === "\n") {
      this.line++;
      this.column = 1;
    } else {
      this.column++;
    }
    return ch;
  }

  /** Consumes the next character only if it equals `expected`. Used for `<=`, `==`, `&&` ... */
  private match(expected: string): boolean {
    if (this.peek() !== expected) {
      return false;
    }
    this.advance();
    return true;
  }

  // ---------------------------------------------------------------------------
  // Token output helpers
  // ---------------------------------------------------------------------------

  /** Remembers where the next token starts. */
  private beginToken(): void {
    this.tokenStartPosition = this.position;
    this.tokenStartLine = this.line;
    this.tokenStartColumn = this.column;
  }

  /** The source text from the token start up to the current position. */
  private currentLexeme(): string {
    return this.source.slice(this.tokenStartPosition, this.position);
  }

  private addToken(type: TokenType): void {
    this.tokens.push({
      type,
      lexeme: this.currentLexeme(),
      line: this.tokenStartLine,
      column: this.tokenStartColumn,
    });
  }

  /**
   * Reports a lexical error at the token start and emits one ERROR token.
   * `lexeme` defaults to the text scanned so far.
   */
  private addError(code: string, message: string, lexeme: string = this.currentLexeme()): void {
    const line = this.tokenStartLine;
    const column = this.tokenStartColumn;
    this.tokens.push({ type: "ERROR", lexeme, line, column });
    this.errors.push(createDiagnostic("lexical", "error", code, message, line, column));
  }

  // ---------------------------------------------------------------------------
  // DFA: the start state dispatches on the first character of a token
  // ---------------------------------------------------------------------------

  /** Scans one token (or skips whitespace/comments). Called repeatedly by `scanAll`. */
  private scanToken(): void {
    this.beginToken();
    const ch = this.advance();
    switch (ch) {
      // Whitespace is discarded. `advance` already handled line counting for "\n".
      case " ":
      case "\t":
      case "\r":
      case "\n":
        return;

      // Single-character tokens
      case "+":
        return this.addToken("PLUS");
      case "-":
        return this.addToken("MINUS");
      case "*":
        return this.addToken("STAR");
      case "%":
        return this.addToken("PERCENT");
      case "{":
        return this.addToken("LBRACE");
      case "}":
        return this.addToken("RBRACE");
      case "(":
        return this.addToken("LPAREN");
      case ")":
        return this.addToken("RPAREN");
      case ";":
        return this.addToken("SEMICOLON");

      // One-or-two character tokens: look ahead one character (maximal munch)
      case "<":
        return this.addToken(this.match("=") ? "LE" : "LT");
      case ">":
        return this.addToken(this.match("=") ? "GE" : "GT");
      case "=":
        return this.addToken(this.match("=") ? "EQ" : "ASSIGN");
      case "!":
        return this.addToken(this.match("=") ? "NE" : "NOT");

      // Two-character-only tokens: a single '&' or '|' is an error
      case "&":
        if (this.match("&")) return this.addToken("AND");
        return this.addError(LEX_LONE_AMPERSAND_OR_PIPE, "Unexpected '&': did you mean '&&'?");
      case "|":
        if (this.match("|")) return this.addToken("OR");
        return this.addError(LEX_LONE_AMPERSAND_OR_PIPE, "Unexpected '|': did you mean '||'?");

      // '/' starts a comment or is the division operator
      case "/":
        return this.scanSlash();

      default:
        if (isDigit(ch)) return this.scanNumber();
        if (isIdentifierStart(ch)) return this.scanIdentifierOrKeyword();
        return this.scanInvalidCharacter(ch);
    }
  }

  /** After '/': `//` line comment, `/*` block comment, or the SLASH operator. */
  private scanSlash(): void {
    if (this.match("/")) {
      this.skipLineComment();
    } else if (this.match("*")) {
      this.skipBlockComment();
    } else {
      this.addToken("SLASH");
    }
  }

  /** `// ...`: skip up to (not including) the end of the line. */
  private skipLineComment(): void {
    while (!this.isAtEnd() && this.peek() !== "\n") {
      this.advance();
    }
  }

  /**
   * `/* ... *\/`: skip until the first `*\/`. Block comments do NOT nest.
   * If the input ends first, report LEX005 at the line where the comment opened.
   */
  private skipBlockComment(): void {
    while (!this.isAtEnd()) {
      if (this.peek() === "*" && this.peekNext() === "/") {
        this.advance(); // '*'
        this.advance(); // '/'
        return;
      }
      this.advance();
    }
    this.addError(
      LEX_UNTERMINATED_COMMENT,
      "Unterminated block comment: '/*' is never closed with '*/'",
      "/*",
    );
  }

  /**
   * Number states. Grammar: INT = [0-9]+ ; FLOAT = [0-9]+ '.' [0-9]+
   *
   * The first digit is already consumed. Detects these errors:
   *   `12.`    a '.' with no digits after it        -> LEX003
   *   `1.2.3`  more than one '.'                    -> LEX003 (one token)
   *   `3.14f`  letters glued to a float             -> LEX003 (one token)
   *   `.5`     is NOT a float: '.' is an invalid character, then INT 5
   *   `9abc`   identifier that starts with a digit  -> LEX004 (one token)
   */
  private scanNumber(): void {
    this.consumeDigits();

    let isFloat = false;
    if (this.peek() === ".") {
      if (!isDigit(this.peekNext())) {
        this.advance(); // consume the '.' so it is part of the error lexeme
        const message = `Malformed number '${this.currentLexeme()}': '.' must be followed by at least one digit`;
        return this.addError(LEX_MALFORMED_NUMBER, message);
      }
      this.advance(); // '.'
      this.consumeDigits();
      isFloat = true;
    }

    // Float followed by another '.' or by letters (`1.2.3`, `3.14f`): ONE error token.
    if (isFloat && (this.peek() === "." || isIdentifierPart(this.peek()))) {
      while (this.peek() === "." || isIdentifierPart(this.peek())) {
        this.advance();
      }
      return this.addError(LEX_MALFORMED_NUMBER, `Malformed number '${this.currentLexeme()}'`);
    }

    // Integer followed by letters or '_' (`9abc`): ONE "invalid identifier" token, not INT + ID.
    if (!isFloat && isIdentifierPart(this.peek())) {
      while (isIdentifierPart(this.peek())) {
        this.advance();
      }
      const message = `Invalid identifier '${this.currentLexeme()}': identifiers must start with a letter or '_', not a digit`;
      return this.addError(LEX_INVALID_IDENTIFIER, message);
    }

    this.addToken(isFloat ? "FLOAT_LITERAL" : "INT_LITERAL");
  }

  private consumeDigits(): void {
    while (isDigit(this.peek())) {
      this.advance();
    }
  }

  /**
   * Identifier state: read the longest run of `[A-Za-z0-9_]`, THEN check the
   * keyword table. Checking after scanning gives the longest match, so
   * "iffy" is an identifier, not the keyword "if" followed by "fy".
   */
  private scanIdentifierOrKeyword(): void {
    while (isIdentifierPart(this.peek())) {
      this.advance();
    }
    const keywordType = KEYWORDS.get(this.currentLexeme());
    this.addToken(keywordType ?? "IDENTIFIER");
  }

  /**
   * Any character the language does not use (e.g. '@', '#', '"', '.').
   * A character outside the Basic Multilingual Plane (such as an emoji) is two
   * UTF-16 code units; both are consumed so the error shows the whole character.
   */
  private scanInvalidCharacter(ch: string): void {
    const code = ch.charCodeAt(0);
    const isHighSurrogate = code >= 0xd800 && code <= 0xdbff;
    if (isHighSurrogate && !this.isAtEnd()) {
      this.advance();
    }
    const lexeme = this.currentLexeme();
    this.addError(LEX_INVALID_CHARACTER, `Invalid character ${describeCharacter(lexeme)}`);
  }
}
