/**
 * Small helpers shared by the phase panels: colors, clipboard/download, and
 * extracting the grammar from docs/grammar.md for the grammar drawer.
 */
import type { AstNode, TokenCategory } from "../../compiler";

/** How many rows a long list shows before "Show more" is needed. */
export const PAGE_SIZE = 200;

/** Colors for token categories (same hues as the editor highlighting). */
export const CATEGORY_COLORS: Record<TokenCategory, string> = {
  keyword: "var(--tok-keyword)",
  identifier: "var(--color-ink)",
  literal: "var(--color-tac-end)",
  operator: "var(--tok-operator)",
  delimiter: "var(--color-ink-2)",
  eof: "var(--color-ink-3)",
  error: "var(--color-err)",
};

/** Colors (CSS variables) for AST node kinds: statements, operators, literals, names. */
export function astKindColor(kind: AstNode["kind"]): string {
  switch (kind) {
    case "Program":
    case "Block":
      return "var(--color-ink-2)";
    case "VarDecl":
    case "Assign":
    case "If":
    case "While":
    case "Print":
    case "DeclList":
    case "ExprStmt":
    case "For":
    case "DoWhile":
    case "Break":
    case "Continue":
    case "ArrayDecl":
    case "FunctionDecl":
    case "Param":
    case "Return":
    case "Include":
    case "Using":
    case "Output":
    case "Input":
    case "OutputValue":
    case "InputTarget":
    case "Import":
    case "ClassDecl":
    case "ScannerDecl":
      return "var(--color-parser)";
    case "BinaryOp":
    case "UnaryOp":
    case "AssignExpr":
    case "UpdateExpr":
    case "Call":
    case "Index":
    case "ScannerRead":
    case "ArrayLength":
      return "var(--color-symbols)";
    case "IntLiteral":
    case "FloatLiteral":
    case "BoolLiteral":
    case "CharLiteral":
    case "StringLiteral":
      return "var(--color-ast)";
    case "Identifier":
      return "var(--color-lexer)";
  }
}

/** Badge colors for the three variable types: int blue, float orange, bool pink. */
export const TYPE_COLORS: Record<string, string> = {
  int: "var(--type-int)",
  float: "var(--type-float)",
  bool: "var(--type-bool)",
  char: "var(--type-int)",
  double: "var(--type-float)",
};

/** Copies text to the clipboard (no-op where the Clipboard API is unavailable). */
export function copyText(text: string): void {
  void navigator.clipboard?.writeText(text);
}

/** Downloads text as a file, e.g. downloadText("ast.dot", dot). */
export function downloadText(fileName: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

/**
 * Returns the first ``` code block of a Markdown document. Used to show the
 * CFG from docs/grammar.md, so the drawer always matches the documentation.
 */
export function firstCodeBlock(markdown: string): string {
  const normalized = markdown.replace(/\r\n/g, "\n");
  const start = normalized.indexOf("```");
  if (start === -1) return normalized;
  const bodyStart = normalized.indexOf("\n", start) + 1;
  const end = normalized.indexOf("```", bodyStart);
  return normalized.slice(bodyStart, end === -1 ? undefined : end).trimEnd();
}
