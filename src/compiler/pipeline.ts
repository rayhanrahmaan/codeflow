/**
 * The compiler pipeline: runs all six phases on a source string.
 *
 *   1 Lexer -> 2 Parser -> 3 AST -> 4 Symbol Table -> 5 Semantic -> 6 TAC
 *
 * Policy (so the user sees as many problems as possible in one run):
 *   - The lexer and the parser ALWAYS run. The parser recovers from errors.
 *   - Semantic analysis (which also builds the symbol table) ALWAYS runs,
 *     on the possibly partial AST.
 *   - TAC is generated ONLY if there are zero errors in all earlier phases.
 *     Otherwise `tac` is null and `tacSkippedReason` explains why.
 *     (Warnings do not block TAC.)
 */
import type { ProgramNode } from "./ast/astTypes";
import { generateTac } from "./codegen/tacGenerator";
import type { TacInstruction } from "./codegen/tacTypes";
import { createDiagnostic, type Diagnostic } from "./diagnostics/diagnostic";
import {
  SEM_REDECLARATION,
  SEM_SCOPE_VIOLATION,
  SEM_UNDECLARED,
  UNS_UNSUPPORTED_FEATURE,
} from "./diagnostics/errorCodes";
import { DEFAULT_LANGUAGE, LANGUAGE_INFO, type Language } from "./language";
import { tokenize } from "./lexer/lexer";
import type { Token } from "./lexer/tokenTypes";
import type { ParseTraceEntry } from "./parser/parseTrace";
import { parse } from "./parser/parser";
import { buildChecklist, type SemanticCheck } from "./semantic/checklist";
import { analyze } from "./semantic/semanticAnalyzer";
import type { SymbolTableSnapshot } from "./symbolTable/symbolTable";

/** The six phases, numbered as in the lab manual. */
export type PhaseNumber = 1 | 2 | 3 | 4 | 5 | 6;
export type PhaseStatus = "success" | "error" | "skipped";

/** Everything the UI and the CLI need to show every phase. */
export interface CompilationResult {
  /** The language mode the source was compiled as. */
  language: Language;
  source: string;
  // Phase 1
  tokens: Token[];
  lexicalErrors: Diagnostic[];
  // Phase 2
  parseTrace: ParseTraceEntry[];
  parseTraceTruncated: boolean;
  syntaxErrors: Diagnostic[];
  // Phase 3 (partial if there were syntax errors)
  ast: ProgramNode | null;
  // Phase 4: every scope ever created, including closed ones
  symbolTable: SymbolTableSnapshot;
  // Phase 5
  semanticErrors: Diagnostic[];
  semanticWarnings: Diagnostic[];
  checklist: SemanticCheck[];
  // Phase 6
  tac: TacInstruction[] | null;
  tacSkippedReason?: string;
  // Overview
  phaseStatus: Record<PhaseNumber, PhaseStatus>;
  /** Milliseconds per phase: lexer, parser, semantic, tac, total. */
  timingsMs: Record<string, number>;
}

/** Human-readable phase names, indexed by phase number. */
export const PHASE_NAMES: Record<PhaseNumber, string> = {
  1: "Lexer",
  2: "Parser",
  3: "AST",
  4: "Symbol Table",
  5: "Semantic",
  6: "TAC",
};

/** Semantic errors that are about declarations and scopes (shown on the Symbol Table phase). */
const SYMBOL_ERROR_CODES: readonly string[] = [
  SEM_UNDECLARED,
  SEM_REDECLARATION,
  SEM_SCOPE_VIOLATION,
];

/** The semantic errors about declarations and scopes (SEM001-SEM003). */
export function symbolTableErrors(semanticErrors: readonly Diagnostic[]): Diagnostic[] {
  return semanticErrors.filter((error) => SYMBOL_ERROR_CODES.includes(error.code));
}

/**
 * A millisecond clock that works in the browser and in Node. `performance` is
 * looked up at run time because this folder is compiled without DOM/Node types.
 */
function now(): number {
  const clock = (globalThis as { performance?: { now(): number } }).performance;
  return clock === undefined ? Date.now() : clock.now();
}

/**
 * Runs all six phases on `source`, read as `language` (default "mini", so
 * `compile(source)` behaves exactly as before language modes existed).
 * Never throws for bad input.
 */
export function compile(source: string, language: Language = DEFAULT_LANGUAGE): CompilationResult {
  if (language !== "mini") {
    return modeNotAvailable(source, language);
  }
  return compileMini(source);
}

/** The original mini-language pipeline. */
function compileMini(source: string): CompilationResult {
  const start = now();

  const lexResult = tokenize(source);
  const afterLexer = now();

  const parseResult = parse(lexResult.tokens);
  const afterParser = now();

  const semanticResult = analyze(parseResult.ast);
  const afterSemantic = now();

  const lexicalErrors = lexResult.errors;
  const syntaxErrors = parseResult.errors;
  const semanticErrors = semanticResult.errors;
  const errorCount = lexicalErrors.length + syntaxErrors.length + semanticErrors.length;

  const tac = errorCount === 0 ? generateTac(parseResult.ast) : null;
  const afterTac = now();

  const result: CompilationResult = {
    language: "mini",
    source,
    tokens: lexResult.tokens,
    lexicalErrors,
    parseTrace: parseResult.trace,
    parseTraceTruncated: parseResult.traceTruncated,
    syntaxErrors,
    ast: parseResult.ast,
    symbolTable: semanticResult.symbolTable,
    semanticErrors,
    semanticWarnings: semanticResult.warnings,
    checklist: buildChecklist(semanticErrors),
    tac,
    phaseStatus: {
      1: lexicalErrors.length > 0 ? "error" : "success",
      2: syntaxErrors.length > 0 ? "error" : "success",
      3: syntaxErrors.length > 0 ? "error" : "success", // the AST is partial
      4: symbolTableErrors(semanticErrors).length > 0 ? "error" : "success",
      5: semanticErrors.length > 0 ? "error" : "success",
      6: tac === null ? "skipped" : "success",
    },
    timingsMs: {
      lexer: afterLexer - start,
      parser: afterParser - afterLexer,
      semantic: afterSemantic - afterParser,
      tac: afterTac - afterSemantic,
      total: afterTac - start,
    },
  };
  if (tac === null) {
    result.tacSkippedReason = describeSkippedTac(result);
  }
  return result;
}

/**
 * Placeholder result for a mode whose front-end is not built yet: an empty
 * program plus one UNS001 error that names the language. Front-ends for
 * C, C++ and Java replace this one by one.
 */
function modeNotAvailable(source: string, language: Language): CompilationResult {
  const empty = compileMini("");
  const name = LANGUAGE_INFO[language].displayName;
  const error = createDiagnostic(
    "syntax",
    "error",
    UNS_UNSUPPORTED_FEATURE,
    `${name} mode is not supported in this compiler yet`,
    1,
    1,
  );
  const result: CompilationResult = {
    ...empty,
    language,
    source,
    syntaxErrors: [error],
    tac: null,
    phaseStatus: { ...empty.phaseStatus, 2: "error", 3: "error", 6: "skipped" },
  };
  result.tacSkippedReason = describeSkippedTac(result);
  return result;
}

/** All errors of every phase (warnings excluded). */
export function allErrors(result: CompilationResult): Diagnostic[] {
  return [...result.lexicalErrors, ...result.syntaxErrors, ...result.semanticErrors];
}

/** e.g. "TAC generation skipped because earlier phases reported 3 errors (1 lexical, 2 semantic)" */
function describeSkippedTac(result: CompilationResult): string {
  const parts: string[] = [];
  if (result.lexicalErrors.length > 0) parts.push(`${result.lexicalErrors.length} lexical`);
  if (result.syntaxErrors.length > 0) parts.push(`${result.syntaxErrors.length} syntax`);
  if (result.semanticErrors.length > 0) parts.push(`${result.semanticErrors.length} semantic`);
  const total = allErrors(result).length;
  const noun = total === 1 ? "error" : "errors";
  return `TAC generation skipped because earlier phases reported ${total} ${noun} (${parts.join(", ")})`;
}
