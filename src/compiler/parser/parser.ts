/**
 * Phase 2: Syntax Analyzer (hand-written recursive-descent parser).
 *
 * Entry point: `parse(tokens)`. Grammar functions are split into
 *   statementParser.ts   program, statement, declaration, if, while, ...
 *   expressionParser.ts  expression ... primary (one function per precedence level)
 *   parserState.ts       token cursor + check/match/expect helpers
 *   recovery.ts          panic-mode error recovery
 *   parseTrace.ts        the enter/exit/match trace shown in the UI
 */
import type { ProgramNode } from "../ast/astTypes";
import type { Diagnostic } from "../diagnostics/diagnostic";
import { DEFAULT_LANGUAGE, type Language } from "../language";
import type { Token } from "../lexer/tokenTypes";
import type { ParseTraceEntry } from "./parseTrace";
import { ParserState } from "./parserState";
import { parseProgram } from "./statementParser";

/** Output of Phase 2. */
export interface ParseResult {
  /** The (possibly partial) AST. Statements with syntax errors are left out. */
  ast: ProgramNode;
  errors: Diagnostic[];
  trace: ParseTraceEntry[];
  /** True if the trace hit MAX_TRACE_ENTRIES and later steps were not recorded. */
  traceTruncated: boolean;
}

/**
 * Parses a token stream (from `tokenize`) into an AST, using the grammar of
 * `language` (default "mini"; see docs/grammar.md and docs/language-support.md).
 *
 * It never throws for bad input: syntax errors are collected in `errors`,
 * and panic-mode recovery lets parsing continue so that every error is found.
 */
export function parse(
  tokens: readonly Token[],
  language: Language = DEFAULT_LANGUAGE,
): ParseResult {
  const state = new ParserState(tokens, language);
  const ast = parseProgram(state);
  return {
    ast,
    errors: state.errors,
    trace: state.trace.entries,
    traceTruncated: state.trace.truncated,
  };
}
