/**
 * Per-phase numbers for the pipeline bar. Pure lookups into the
 * CompilationResult (no compiler logic is repeated here).
 */
import { symbolTableErrors, type CompilationResult, type PhaseNumber } from "../compiler";

/** Number of errors shown on a phase's pill. */
export function phaseErrorCount(result: CompilationResult, phase: PhaseNumber): number {
  switch (phase) {
    case 1:
      return result.lexicalErrors.length;
    case 2:
    case 3:
      return result.syntaxErrors.length;
    case 4:
      return symbolTableErrors(result.semanticErrors).length;
    case 5:
      return result.semanticErrors.length;
    case 6:
      return 0;
  }
}

/** Which timing belongs to which phase. The AST comes from the parser, and the
 * symbol table is filled during semantic analysis, so those pills share a timing. */
const TIMING_KEYS: Record<PhaseNumber, string> = {
  1: "lexer",
  2: "parser",
  3: "parser",
  4: "semantic",
  5: "semantic",
  6: "tac",
};

/** Time spent in a phase, in milliseconds. */
export function phaseTimeMs(result: CompilationResult, phase: PhaseNumber): number {
  return result.timingsMs[TIMING_KEYS[phase]] ?? 0;
}
