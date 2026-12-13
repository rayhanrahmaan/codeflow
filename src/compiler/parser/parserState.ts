/**
 * Parser state: the token cursor plus the helpers every grammar function uses.
 *
 *   peek()      look at the current token
 *   advance()   consume the current token
 *   check(t)    is the current token of type t?
 *   match(...)  consume the current token if it is one of the given types
 *   expect(t)   consume a token of type t, or report a syntax error
 *
 * It also records the parse trace and collects syntax errors.
 */
import { createDiagnostic, type Diagnostic } from "../diagnostics/diagnostic";
import { UNS_UNSUPPORTED_FEATURE } from "../diagnostics/errorCodes";
import { LANGUAGE_INFO, LANGUAGE_RULES, type Language, type LanguageRules } from "../language";
import { TOKEN_DESCRIPTIONS, type Token, type TokenType } from "../lexer/tokenTypes";
import { TraceRecorder } from "./parseTrace";
import { UNSUPPORTED_WORDS } from "./unsupported";

/**
 * Internal signal: "this statement cannot be parsed". Thrown by a grammar
 * function and caught by the nearest statement-list loop, which then runs
 * panic-mode recovery. It never escapes the parser.
 */
export class ParseError extends Error {}

/** How a token is named in error messages: `'while'`, `'x'`, or `end of input`. */
export function describeToken(token: Token): string {
  return token.type === "EOF" ? "end of input" : `'${token.lexeme}'`;
}

/** Where something starts in the source: a token or an AST node. */
export interface SourcePosition {
  line: number;
  column: number;
}

export class ParserState {
  /** Tokens to parse. Lexical ERROR tokens are removed (the lexer already reported them). */
  private readonly tokens: Token[];
  /** Index of the current (next unconsumed) token. */
  private current = 0;
  /** True right after an error: further errors are suppressed until a token is matched. */
  private panicMode = false;
  /** Names of the grammar rules currently being parsed (innermost last). */
  private readonly ruleStack: string[] = [];

  readonly errors: Diagnostic[] = [];
  readonly trace = new TraceRecorder();
  /** The language mode being parsed. */
  readonly language: Language;
  /** Grammar switches of that mode (e.g. `extendedSyntax` for C, C++ and Java). */
  readonly rules: LanguageRules;

  constructor(tokens: readonly Token[], language: Language = "mini") {
    this.language = language;
    this.rules = LANGUAGE_RULES[language];
    this.tokens = tokens.filter((token) => token.type !== "ERROR");
    const last = this.tokens[this.tokens.length - 1];
    if (last === undefined || last.type !== "EOF") {
      // Defensive: the lexer always adds EOF, but the parser must never run off the end.
      const line = last === undefined ? 1 : last.line;
      this.tokens.push({ type: "EOF", lexeme: "", line, column: 1 });
    }
  }

  // ---------------------------------------------------------------------------
  // Token cursor
  // ---------------------------------------------------------------------------

  /** The current token (not yet consumed). At the end this is always the EOF token. */
  peek(): Token {
    return this.tokens[this.current];
  }

  /**
   * The token `offset` places after the current one (0 = the current token),
   * or the EOF token past the end. Used where one token of lookahead is not
   * enough, e.g. to tell `int f(` (a function) from `int x;`.
   */
  peekAhead(offset: number): Token {
    const index = Math.min(this.current + offset, this.tokens.length - 1);
    return this.tokens[index];
  }

  /**
   * Reports UNS001 at the current token for a feature outside the supported
   * subset, e.g. "Variable-length arrays are not supported in this compiler
   * (C mode)", and returns the ParseError to throw. `verb` agrees with
   * `feature` ("is" for a singular subject); `hint` is added after a colon.
   */
  unsupported(
    feature: string,
    verb: "is" | "are" = "are",
    hint = "",
    at: SourcePosition = this.peek(),
  ): ParseError {
    const mode = LANGUAGE_INFO[this.language].displayName;
    const suffix = hint === "" ? "" : `: ${hint}`;
    const message = `${feature} ${verb} not supported in this compiler (${mode} mode)${suffix}`;
    return this.errorAtToken(at, UNS_UNSUPPORTED_FEATURE, message);
  }

  /**
   * If the current token is an identifier that names an unsupported feature
   * of this mode (`struct`, `malloc`, ...), returns the UNS001 error to throw.
   */
  unsupportedWord(): ParseError | null {
    const token = this.peek();
    if (token.type !== "IDENTIFIER") return null;
    const entry = UNSUPPORTED_WORDS[this.language].get(token.lexeme);
    return entry === undefined ? null : this.unsupported(entry.feature, entry.verb);
  }

  /** The most recently consumed token (or the first token if none was consumed). */
  previous(): Token {
    return this.tokens[Math.max(0, this.current - 1)];
  }

  /** Index of the current token. Used by recovery to check that progress was made. */
  position(): number {
    return this.current;
  }

  isAtEnd(): boolean {
    return this.peek().type === "EOF";
  }

  /** Is the current token of the given type? (Does not consume it.) */
  check(type: TokenType): boolean {
    return this.peek().type === type;
  }

  /** Is the current token one of the given types? (Does not consume it.) */
  checkAny(types: readonly TokenType[]): boolean {
    return types.includes(this.peek().type);
  }

  /**
   * Consumes the current token and returns it. A successful match ends panic
   * mode, so the next real error will be reported again.
   */
  advance(): Token {
    const token = this.peek();
    if (!this.isAtEnd()) {
      this.current++;
    }
    this.panicMode = false;
    this.trace.record({
      depth: this.ruleStack.length,
      action: "match",
      rule: this.ruleStack[this.ruleStack.length - 1],
      token: token.lexeme,
      line: token.line,
    });
    return token;
  }

  /** If the current token is one of `types`, consume it and return true. */
  match(...types: TokenType[]): boolean {
    if (!this.checkAny(types)) {
      return false;
    }
    this.advance();
    return true;
  }

  /**
   * Consumes a token of the expected type, or reports a syntax error and
   * throws ParseError. `context` completes the message, e.g.
   *   expect("SEMICOLON", "SYN001", "after print statement")
   *   -> "Expected ';' after print statement but found '}'"
   */
  expect(type: TokenType, code: string, context: string): Token {
    if (this.check(type)) {
      return this.advance();
    }
    const message = `Expected ${TOKEN_DESCRIPTIONS[type]} ${context} but found ${describeToken(this.peek())}`;
    throw this.errorAfterPrevious(code, message);
  }

  /**
   * Consumes the ';' that ends a statement. If it is missing, the error is
   * reported but NOT thrown: everything before the ';' was parsed correctly,
   * so the statement is kept in the AST. (Dropping it would cause follow-up
   * semantic errors, e.g. "undeclared variable" after `int x = 5` without ';'.)
   * Parsing then continues at the current token; if that token cannot start
   * a statement, the normal recovery handles it (silently, in panic mode).
   */
  expectSemicolon(code: string, context: string): void {
    if (this.check("SEMICOLON")) {
      this.advance();
      return;
    }
    const message = `Expected ';' ${context} but found ${describeToken(this.peek())}`;
    this.errorAfterPrevious(code, message); // reported, deliberately not thrown
  }

  /**
   * Called at the start of each item of a statement list (C, C++, Java):
   * a top-level item or a statement in a block. Right after ';', '}' or a
   * preprocessor line the item is a fresh start, so an error in its first
   * token (e.g. `string s;` right after a recovered error) is not a
   * follow-up of the previous one: panic mode ends. (Elsewhere, e.g. inside
   * a skipped struct body, panic mode stays on. A '}' here is always left
   * over from an earlier error, so it never ends it.) Mini keeps its
   * original recovery and never calls this.
   */
  startItem(): void {
    const boundaries: readonly TokenType[] = ["SEMICOLON", "RBRACE", "DIRECTIVE"];
    if (this.check("RBRACE")) return;
    if (this.current === 0 || boundaries.includes(this.previous().type)) {
      this.panicMode = false;
    }
  }

  /** Skips one token during recovery WITHOUT ending panic mode. Returns the skipped token. */
  skipToken(): Token {
    const token = this.peek();
    if (!this.isAtEnd()) {
      this.current++;
    }
    return token;
  }

  // ---------------------------------------------------------------------------
  // Error reporting
  // ---------------------------------------------------------------------------

  /**
   * Reports an error AT the current token (used when a token is unexpected).
   * Returns a ParseError for the caller to `throw`.
   */
  errorAtCurrent(code: string, message: string): ParseError {
    return this.errorAtToken(this.peek(), code, message);
  }

  /** Reports an error at the position of `token` (or node) and returns a ParseError to `throw`. */
  errorAtToken(token: SourcePosition, code: string, message: string): ParseError {
    this.report(code, message, token.line, token.column);
    return new ParseError(message);
  }

  /**
   * Reports an error just AFTER the previous token, which is where a missing
   * symbol (such as ';' or ')') belongs. Returns a ParseError to `throw`.
   */
  errorAfterPrevious(code: string, message: string): ParseError {
    const { line, column } = this.positionAfterPrevious();
    this.report(code, message, line, column);
    return new ParseError(message);
  }

  /** Line/column right after the previous token (or of the current token if nothing was consumed). */
  positionAfterPrevious(): { line: number; column: number } {
    if (this.current === 0) {
      return { line: this.peek().line, column: this.peek().column };
    }
    const previous = this.previous();
    return { line: previous.line, column: previous.column + previous.lexeme.length };
  }

  /**
   * Records a syntax error. In panic mode the error is suppressed (it is
   * almost certainly a follow-up of the previous one), unless `evenInPanicMode`.
   */
  report(
    code: string,
    message: string,
    line: number,
    column: number,
    evenInPanicMode = false,
  ): void {
    if (this.panicMode && !evenInPanicMode) {
      return;
    }
    this.panicMode = true;
    this.errors.push(createDiagnostic("syntax", "error", code, message, line, column));
    this.trace.record({
      depth: this.ruleStack.length,
      action: "error",
      rule: this.ruleStack[this.ruleStack.length - 1],
      token: this.peek().lexeme,
      message,
      line,
    });
  }

  // ---------------------------------------------------------------------------
  // Trace helpers
  // ---------------------------------------------------------------------------

  /**
   * Runs one grammar rule and records "enter" before and "exit" after it.
   * `finally` makes sure "exit" is recorded even when the rule throws ParseError.
   */
  traced<T>(rule: string, parseRule: () => T): T {
    const line = this.peek().line;
    this.trace.record({ depth: this.ruleStack.length, action: "enter", rule, line });
    this.ruleStack.push(rule);
    try {
      return parseRule();
    } finally {
      this.ruleStack.pop();
      this.trace.record({
        depth: this.ruleStack.length,
        action: "exit",
        rule,
        line: this.previous().line,
      });
    }
  }

  /** Records a "recover" trace entry describing what panic-mode recovery skipped. */
  recordRecovery(skipped: readonly string[]): void {
    const resumeAt = describeToken(this.peek());
    const what = skipped.length === 0 ? "nothing" : skipped.map((s) => `'${s}'`).join(" ");
    this.trace.record({
      depth: this.ruleStack.length,
      action: "recover",
      rule: this.ruleStack[this.ruleStack.length - 1],
      token: this.peek().lexeme,
      message: `Skipped ${what}; resuming at ${resumeAt}`,
      line: this.peek().line,
    });
  }
}
