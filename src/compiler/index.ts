/**
 * Public API of the compiler.
 *
 * Everything inside src/compiler/ is pure TypeScript: it never imports React,
 * the DOM, Node modules, or npm packages. That lets the same code run in the
 * browser, in Vitest, and in the Node CLI (see tests/unit/purity.test.ts).
 */

/** The six compiler phases, in pipeline order. Used for labels in the UI and CLI. */
export const COMPILER_PHASES = [
  "Lexer",
  "Parser",
  "AST",
  "Symbol Table",
  "Semantic",
  "TAC",
] as const;
