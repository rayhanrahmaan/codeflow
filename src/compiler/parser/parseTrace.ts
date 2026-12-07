/**
 * Parse trace: a step-by-step log of what the recursive-descent parser did.
 * The UI shows it as an indented tree so you can watch the descent through
 * the grammar rules.
 */

/** What happened at one step of the parse. */
export type TraceAction = "enter" | "exit" | "match" | "error" | "recover";

/** One step of the parse. */
export interface ParseTraceEntry {
  /** Nesting depth of rule calls (0 = program). Used for indentation. */
  depth: number;
  action: TraceAction;
  /** Grammar rule name, e.g. "whileStatement" (for enter/exit, and the rule a match happened in). */
  rule?: string;
  /** Lexeme of the token involved (for match/error/recover). */
  token?: string;
  /** Extra text: the error message, or what recovery skipped. */
  message?: string;
  /** Source line of the token involved. */
  line: number;
}

/** The trace stops growing after this many entries, so huge inputs stay fast. */
export const MAX_TRACE_ENTRIES = 5000;

/**
 * Collects trace entries up to MAX_TRACE_ENTRIES. After the cap, new entries
 * are dropped and `truncated` becomes true.
 */
export class TraceRecorder {
  readonly entries: ParseTraceEntry[] = [];
  truncated = false;

  /** Adds an entry unless the cap has been reached. */
  record(entry: ParseTraceEntry): void {
    if (this.entries.length >= MAX_TRACE_ENTRIES) {
      this.truncated = true;
      return;
    }
    this.entries.push(entry);
  }
}
