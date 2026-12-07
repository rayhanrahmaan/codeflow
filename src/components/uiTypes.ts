/**
 * Small types and constants shared by the UI components.
 * (Kept in a .ts file so the .tsx files only export components.)
 */
import type { PhaseNumber } from "../compiler";

/** The tabs of the right-hand pane: one per phase, plus all diagnostics. */
export type TabId = "lexer" | "parser" | "ast" | "symbols" | "semantic" | "tac" | "diagnostics";

/** Which tab shows which phase. */
export const PHASE_TABS: Record<PhaseNumber, TabId> = {
  1: "lexer",
  2: "parser",
  3: "ast",
  4: "symbols",
  5: "semantic",
  6: "tac",
};

export const TAB_LABELS: Record<TabId, string> = {
  lexer: "Tokens",
  parser: "Parser",
  ast: "AST",
  symbols: "Symbol Table",
  semantic: "Semantic",
  tac: "TAC",
  diagnostics: "All Diagnostics",
};

/**
 * A request to move the editor cursor to a source position. `requestId`
 * changes on every request, so clicking the same line twice still jumps.
 */
export interface JumpTarget {
  line: number;
  column: number;
  requestId: number;
}

/** Callbacks every panel receives for cross-highlighting with the editor. */
export interface SourceLinkProps {
  /** Highlight a source line while hovering (null = remove the highlight). */
  onHoverLine: (line: number | null) => void;
  /** Move the editor cursor to a position (on click). */
  onJumpTo: (line: number, column: number) => void;
}
