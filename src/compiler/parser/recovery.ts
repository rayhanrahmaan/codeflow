/**
 * Panic-mode error recovery (see docs/grammar.md, section 7).
 *
 * After a syntax error the parser throws away tokens until it reaches a
 * point where a new statement can safely start, then carries on parsing.
 */
import type { TokenType } from "../lexer/tokenTypes";
import type { ParserState } from "./parserState";

/**
 * Tokens that can only appear at the START of a statement:
 * FIRST(statement) without IDENTIFIER. IDENTIFIER is left out because it
 * also appears in the middle of expressions, so it is not a safe restart point.
 */
export const STATEMENT_START_TOKENS: readonly TokenType[] = [
  "KW_INT",
  "KW_FLOAT",
  "KW_BOOL",
  "KW_IF",
  "KW_WHILE",
  "KW_PRINT",
  "LBRACE",
  // C, C++ and Java only (never produced by the lexer in mini mode)
  "KW_CHAR",
  "KW_DOUBLE",
  "KW_FOR",
  "KW_DO",
  "KW_BREAK",
  "KW_CONTINUE",
  "KW_VOID",
  "KW_RETURN",
  // C and C++ only: a preprocessor line always starts a new top-level item
  "DIRECTIVE",
];

/**
 * After an unsupported type name such as `vector` (the current token),
 * skips the name and its template arguments `< ... >`, so that a type
 * keyword inside them (`vector<int> v;`) is not taken for the start of a new
 * statement. Does nothing if no '<' follows. Stops at ';', '{', '}' and EOF.
 * `>>` closes two levels.
 */
export function skipTemplateArguments(state: ParserState): void {
  if (state.peekAhead(1).type !== "LT") return;
  state.skipToken();
  let depth = 0;
  const stops: readonly TokenType[] = ["SEMICOLON", "LBRACE", "RBRACE", "EOF"];
  do {
    const token = state.peek();
    if (stops.includes(token.type)) return;
    if (token.type === "LT") depth++;
    if (token.type === "GT") depth--;
    if (token.type === "RSHIFT") depth -= 2;
    state.skipToken();
  } while (depth > 0);
}

/**
 * Skips tokens until a synchronizing token:
 *   ';'                          consumed (it ends the broken statement)
 *   '}'                          kept, so the enclosing block can close
 *   a statement-start keyword    kept, the next statement begins there
 *   EOF                          kept
 *
 * `failedStatementStart` is the token index where the broken statement began.
 * If recovery made no progress at all (e.g. a stray '}' at top level), one
 * token is skipped so the parser can never loop forever on the same token.
 */
export function synchronize(state: ParserState, failedStatementStart: number): void {
  const skipped: string[] = [];

  while (!state.isAtEnd()) {
    if (state.check("SEMICOLON")) {
      skipped.push(state.skipToken().lexeme);
      break;
    }
    if (state.check("RBRACE") || state.checkAny(STATEMENT_START_TOKENS)) {
      break;
    }
    skipped.push(state.skipToken().lexeme);
  }

  const madeNoProgress = state.position() === failedStatementStart;
  if (madeNoProgress && !state.isAtEnd()) {
    skipped.push(state.skipToken().lexeme);
  }

  state.recordRecovery(skipped);
}
