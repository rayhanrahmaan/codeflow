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
import { generateTacProgram } from "./codegen/tacGenerator";
import type { TacInstruction, TacVariableTypes } from "./codegen/tacTypes";
import type { Diagnostic } from "./diagnostics/diagnostic";
import { SEM_REDECLARATION, SEM_SCOPE_VIOLATION, SEM_UNDECLARED } from "./diagnostics/errorCodes";
import { DEFAULT_LANGUAGE, type Language } from "./language";
import { tokenize } from "./lexer/lexer";
import type { Token } from "./lexer/tokenTypes";
import type { ParseTraceEntry } from "./parser/parseTrace";
import { parse } from "./parser/parser";
import { buildChecklist, type SemanticCheck } from "./semantic/checklist";
import { analyze } from "./semantic/semanticAnalyzer";
import type { FunctionEntry } from "./symbolTable/functionTable";
import type { SymbolTableSnapshot } from "./symbolTable/symbolTable";
import { runTac, type RunOptions, type RunResult } from "./vm/vm";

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
  /** The function table (C, C++, Java); empty in mini. */
  functions: FunctionEntry[];
  // Phase 5
  semanticErrors: Diagnostic[];
  semanticWarnings: Diagnostic[];
  checklist: SemanticCheck[];
  // Phase 6
  tac: TacInstruction[] | null;
  /** Declared type of every TAC variable (for the VM); null when `tac` is null. */
  tacVariableTypes: TacVariableTypes | null;
  tacSkippedReason?: string;
  // Overview
  phaseStatus: Record<PhaseNumber, PhaseStatus>;
  /** Milliseconds per phase: lexer, parser, semantic, tac, total. */
  timingsMs: Record<string, number>;
  /** The program's output, only when `compile` was asked to run it. */
  run?: RunResult;
}

/** Options of `compile`: also run the program on the VM, with this input. */
export interface CompileOptions extends RunOptions {
  run?: boolean;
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
export function compile(
  source: string,
  language: Language = DEFAULT_LANGUAGE,
  options: CompileOptions = {},
): CompilationResult {
  const start = now();

  const lexResult = tokenize(source, language);
  const afterLexer = now();

  const parseResult = parse(lexResult.tokens, language);
  const afterParser = now();

  const semanticResult = analyze(parseResult.ast, language);
  const afterSemantic = now();

  const lexicalErrors = lexResult.errors;
  const syntaxErrors = parseResult.errors;
  const semanticErrors = semanticResult.errors;
  const errorCount = lexicalErrors.length + syntaxErrors.length + semanticErrors.length;

  const tacProgram = errorCount === 0 ? generateTacProgram(parseResult.ast, language) : null;
  const tac = tacProgram === null ? null : tacProgram.instructions;
  const afterTac = now();

  const result: CompilationResult = {
    language,
    source,
    tokens: lexResult.tokens,
    lexicalErrors,
    parseTrace: parseResult.trace,
    parseTraceTruncated: parseResult.traceTruncated,
    syntaxErrors,
    ast: parseResult.ast,
    symbolTable: semanticResult.symbolTable,
    functions: semanticResult.functions,
    semanticErrors,
    semanticWarnings: semanticResult.warnings,
    checklist: buildChecklist(semanticErrors, language),
    tac,
    tacVariableTypes: tacProgram === null ? null : tacProgram.variableTypes,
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
  if (options.run === true) {
    result.run = runProgram(result, options);
  }
  return result;
}

/**
 * Runs a compiled program on the TAC virtual machine. A program with
 * compile errors is not run: the result holds one explanatory error.
 */
export function runProgram(result: CompilationResult, options: RunOptions = {}): RunResult {
  if (result.tac === null || result.tacVariableTypes === null) {
    const message = "Program not run: fix the compile errors first";
    return { stdout: "", errors: [{ message, line: 0 }], steps: 0 };
  }
  return runTac({ instructions: result.tac, variableTypes: result.tacVariableTypes }, options);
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
