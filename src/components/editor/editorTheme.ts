/**
 * Look of the code editor: a CodeMirror theme in the dashboard's colors,
 * and a line decoration that tints every line that has an error (red) or
 * only warnings (amber).
 */
import { RangeSetBuilder, StateEffect, StateField } from "@codemirror/state";
import { Decoration, EditorView, type DecorationSet } from "@codemirror/view";

/**
 * Editor styles: JetBrains Mono 15px / 1.65, transparent background, muted
 * gutter. Colors are CSS variables from index.css, so they follow the app
 * theme; `dark` only tells CodeMirror which of its own defaults to start from.
 */
export function editorTheme(dark: boolean) {
  return EditorView.theme(
    {
      "&": {
        height: "100%",
        fontSize: "15px",
        backgroundColor: "transparent",
        color: "var(--color-ink)",
      },
      "&.cm-focused": { outline: "none" },
      ".cm-scroller": {
        fontFamily: '"JetBrains Mono Variable", ui-monospace, Consolas, monospace',
        fontVariantLigatures: "none",
        lineHeight: "1.65",
      },
      ".cm-content": { padding: "12px 0", caretColor: "var(--focus)" },
      ".cm-cursor, .cm-dropCursor": { borderLeftColor: "var(--focus)", borderLeftWidth: "2px" },
      ".cm-gutters": {
        backgroundColor: "transparent",
        color: "var(--editor-gutter)",
        border: "none",
        paddingLeft: "6px",
      },
      ".cm-lineNumbers .cm-gutterElement": { padding: "0 10px 0 6px", minWidth: "2.5em" },
      ".cm-activeLineGutter": {
        backgroundColor: "transparent",
        color: "var(--editor-gutter-active)",
      },
      ".cm-activeLine": { backgroundColor: "var(--editor-active-line)" },
      "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, ::selection":
        { backgroundColor: "var(--selection) !important" },
      ".cm-matchingBracket": {
        backgroundColor: "color-mix(in srgb, var(--color-parser) 20%, transparent)",
        outline: "1px solid color-mix(in srgb, var(--color-parser) 50%, transparent)",
      },
      // Our own diagnostics: wavy underlines instead of CodeMirror's dotted image.
      ".cm-lintRange-error": {
        backgroundImage: "none",
        textDecoration: "underline wavy var(--color-err)",
        textUnderlineOffset: "4px",
      },
      ".cm-lintRange-warning": {
        backgroundImage: "none",
        textDecoration: "underline wavy var(--color-warn)",
        textUnderlineOffset: "4px",
      },
      ".cm-lintPoint:after": { borderBottomColor: "var(--color-err)" },
      ".cm-lintPoint-warning:after": { borderBottomColor: "var(--color-warn)" },
      ".cm-gutter-lint": { width: "1.1em" },
      ".cm-lint-marker": {
        width: "0.7em",
        height: "0.7em",
        borderRadius: "999px",
        marginTop: "6px",
      },
      ".cm-lint-marker-error": { content: "none", backgroundColor: "var(--color-err)" },
      ".cm-lint-marker-warning": { content: "none", backgroundColor: "var(--color-warn)" },
      ".cm-tooltip": {
        backgroundColor: "var(--color-raised)",
        border: "1px solid var(--color-line-strong)",
        borderRadius: "10px",
        color: "var(--color-ink)",
        fontFamily: '"Inter Variable", system-ui, sans-serif',
        fontSize: "13px",
        overflow: "hidden",
      },
      ".cm-diagnostic": { padding: "6px 10px" },
      ".cm-diagnostic-error": { borderLeft: "3px solid var(--color-err)" },
      ".cm-diagnostic-warning": { borderLeft: "3px solid var(--color-warn)" },
      ".cm-diagnosticSource": { display: "none" },
      ".cm-error-line": { backgroundColor: "var(--error-line)" },
      ".cm-warning-line": { backgroundColor: "var(--warning-line)" },
    },
    { dark },
  );
}

/** A line with at least one diagnostic: worst severity wins. */
export interface DiagnosticLine {
  line: number;
  severity: "error" | "warning";
}

/** Effect: replace the set of tinted lines. */
export const setDiagnosticLines = StateEffect.define<readonly DiagnosticLine[]>();

const LINE_MARKS = {
  error: Decoration.line({ class: "cm-error-line" }),
  warning: Decoration.line({ class: "cm-warning-line" }),
} as const;

/** Holds the red/amber line tints. */
export const diagnosticLinesField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(decorations, transaction) {
    let result = decorations.map(transaction.changes);
    for (const effect of transaction.effects) {
      if (!effect.is(setDiagnosticLines)) continue;
      const doc = transaction.state.doc;
      const builder = new RangeSetBuilder<Decoration>();
      const sorted = [...effect.value]
        .filter((entry) => entry.line >= 1 && entry.line <= doc.lines)
        .sort((a, b) => a.line - b.line);
      for (const entry of sorted) {
        builder.add(
          doc.line(entry.line).from,
          doc.line(entry.line).from,
          LINE_MARKS[entry.severity],
        );
      }
      result = builder.finish();
    }
    return result;
  },
  provide: (field) => EditorView.decorations.from(field),
});

/** One entry per line, error beating warning. */
export function diagnosticLines(
  diagnostics: readonly { line: number; severity: "error" | "warning" }[],
): DiagnosticLine[] {
  const byLine = new Map<number, "error" | "warning">();
  for (const diagnostic of diagnostics) {
    if (byLine.get(diagnostic.line) !== "error") byLine.set(diagnostic.line, diagnostic.severity);
  }
  return [...byLine].map(([line, severity]) => ({ line, severity }));
}
