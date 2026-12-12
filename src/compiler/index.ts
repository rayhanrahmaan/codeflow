/**
 * Public API of the compiler.
 *
 * Everything inside src/compiler/ is pure TypeScript: it never imports React,
 * the DOM, Node modules, or npm packages. That lets the same code run in the
 * browser, in Vitest, and in the Node CLI (see tests/unit/purity.test.ts).
 *
 * Most callers only need `compile(source, language)`, which runs all six
 * phases. `language` defaults to "mini" (see language.ts). With
 * `{ run: true, stdin }` it also runs the program on the TAC virtual machine
 * (vm/); `runProgram(result)` does the same for an existing result.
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

export * from "./language";
export * from "./pipeline";
export * from "./report";
export * from "./diagnostics";
export * from "./lexer";
export * from "./parser";
export * from "./ast";
export * from "./symbolTable";
export * from "./semantic";
export * from "./codegen";
export * from "./vm";
