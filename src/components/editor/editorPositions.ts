/**
 * Converts the compiler's (line, column) positions to CodeMirror document
 * offsets, and our Diagnostics to CodeMirror lint diagnostics.
 *
 * Both use 1-based lines, and columns count UTF-16 code units, so the
 * conversion is direct: offset = start of line + (column - 1).
 */
import type { Text } from "@codemirror/state";
import type { Diagnostic as LintDiagnostic } from "@codemirror/lint";
import { formatDiagnostic, type Diagnostic, type Token } from "../../compiler";

/** Document offset of a 1-based (line, column), clamped to the document. */
export function positionOf(doc: Text, line: number, column: number): number {
  const safeLine = Math.min(Math.max(line, 1), doc.lines);
  const lineInfo = doc.line(safeLine);
  return Math.min(lineInfo.from + Math.max(column, 1) - 1, lineInfo.to);
}

/**
 * Converts our diagnostics to CodeMirror lint diagnostics (red/amber
 * underlines plus gutter markers). If a token starts exactly at the
 * diagnostic's position, the whole token is underlined; otherwise (for
 * example a missing ';' reported after the previous token) a point marker is
 * shown.
 */
export function toLintDiagnostics(
  doc: Text,
  diagnostics: readonly Diagnostic[],
  tokens: readonly Token[],
): LintDiagnostic[] {
  const tokenLengthAt = new Map<string, number>();
  for (const token of tokens) {
    tokenLengthAt.set(`${token.line}:${token.column}`, token.lexeme.length);
  }

  return diagnostics.map((diagnostic) => {
    const from = positionOf(doc, diagnostic.line, diagnostic.column);
    const length = tokenLengthAt.get(`${diagnostic.line}:${diagnostic.column}`) ?? 0;
    const to = Math.min(from + length, doc.lineAt(from).to);
    return {
      from,
      to,
      severity: diagnostic.severity,
      source: diagnostic.code,
      message: formatDiagnostic(diagnostic),
    };
  });
}
