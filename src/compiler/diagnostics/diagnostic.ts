/**
 * Diagnostics: the single error/warning format shared by every compiler phase.
 *
 * Every phase (lexer, parser, semantic analyzer) reports problems as a list of
 * `Diagnostic` objects instead of throwing exceptions. That way one compile
 * can report many errors, and the UI/CLI can show them all in one place.
 */

/** Which compiler phase found the problem. */
export type Phase = "lexical" | "syntax" | "semantic";

/** Errors stop TAC generation; warnings are informational only. */
export type Severity = "error" | "warning";

/** One error or warning, tied to a source position (1-based line and column). */
export interface Diagnostic {
  phase: Phase;
  severity: Severity;
  /** Stable error code, e.g. "LEX001", "SYN003", "SEM004". See errorCodes.ts. */
  code: string;
  /** Human-readable explanation, e.g. "Invalid character '@'". */
  message: string;
  line: number;
  column: number;
}

/** Display names used when formatting, e.g. "lexical" -> "Lexical". */
const PHASE_LABELS: Record<Phase, string> = {
  lexical: "Lexical",
  syntax: "Syntax",
  semantic: "Semantic",
};

const SEVERITY_LABELS: Record<Severity, string> = {
  error: "Error",
  warning: "Warning",
};

/**
 * Builds a Diagnostic object. A small helper so every phase creates
 * diagnostics the same way.
 */
export function createDiagnostic(
  phase: Phase,
  severity: Severity,
  code: string,
  message: string,
  line: number,
  column: number,
): Diagnostic {
  return { phase, severity, code, message, line, column };
}

/**
 * Formats a diagnostic as one line of text, in the format the lab manual asks for:
 *
 *   [Line 7:5] Semantic Error SEM001: Undeclared variable 'z'
 */
export function formatDiagnostic(diagnostic: Diagnostic): string {
  const phase = PHASE_LABELS[diagnostic.phase];
  const severity = SEVERITY_LABELS[diagnostic.severity];
  return `[Line ${diagnostic.line}:${diagnostic.column}] ${phase} ${severity} ${diagnostic.code}: ${diagnostic.message}`;
}

/**
 * Returns a new array sorted by source position (line, then column).
 * The original array is not modified. Used when phases are merged for display.
 */
export function sortDiagnostics(diagnostics: readonly Diagnostic[]): Diagnostic[] {
  return [...diagnostics].sort((a, b) => a.line - b.line || a.column - b.column);
}
