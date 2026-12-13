/**
 * The source code editor. CodeMirror 6 is used ONLY as a text editor:
 * highlighting comes from our own lexer (miniLanguage.ts) and the error
 * underlines, line tints and gutter dots come from our own Diagnostics.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import CodeMirror, {
  EditorView,
  type ReactCodeMirrorRef,
  type ViewUpdate,
} from "@uiw/react-codemirror";
import { lintGutter, setDiagnostics } from "@codemirror/lint";
import { Copy, Eraser, FileCode } from "lucide-react";
import { LANGUAGE_INFO, type Diagnostic, type Language, type Token } from "../../compiler";
import { copyText } from "../phases/panelUtils";
import IconButton from "../ui/IconButton";
import { useToast } from "../ui/toastContext";
import type { JumpTarget } from "../uiTypes";
import {
  diagnosticLines,
  diagnosticLinesField,
  editorTheme,
  setDiagnosticLines,
} from "./editorTheme";
import { positionOf, toLintDiagnostics } from "./editorPositions";
import { highlightedLineField, languageHighlighting, setHighlightedLine } from "./miniLanguage";

interface CodeEditorProps {
  value: string;
  onChange: (value: string) => void;
  /** Empties the editor (toolbar Clear button). */
  onClear: () => void;
  /** Language mode: picks the lexer for highlighting and the file name. */
  language: Language;
  /** Dark or light editor theme (follows the app theme). */
  dark: boolean;
  /** Diagnostics to underline (from the last compilation). */
  diagnostics: readonly Diagnostic[];
  /** Tokens of the last compilation, used to size the underlines. */
  tokens: readonly Token[];
  /** Line to highlight (cross-highlighting), or null. */
  highlightedLine: number | null;
  /** Latest request to move the cursor, or null. */
  jumpTarget: JumpTarget | null;
}

/** Editor card: toolbar (file name, copy, clear, cursor position) + CodeMirror. */
export default function CodeEditor(props: CodeEditorProps) {
  const { value, onChange, diagnostics, tokens, highlightedLine, jumpTarget, dark, language } =
    props;
  const editorRef = useRef<ReactCodeMirrorRef>(null);
  const [cursor, setCursor] = useState({ line: 1, column: 1 });
  const showToast = useToast();

  const extensions = useMemo(
    () => [
      editorTheme(dark),
      languageHighlighting(language),
      highlightedLineField,
      diagnosticLinesField,
      lintGutter({ hoverTime: 100 }),
      EditorView.lineWrapping,
    ],
    [dark, language],
  );

  // Show the compiler's diagnostics as underlines, gutter dots and line tints.
  useEffect(() => {
    const view = editorRef.current?.view;
    if (!view) return;
    const lint = toLintDiagnostics(view.state.doc, diagnostics, tokens);
    view.dispatch(setDiagnostics(view.state, lint));
    view.dispatch({ effects: setDiagnosticLines.of(diagnosticLines(diagnostics)) });
  }, [diagnostics, tokens]);

  // Cross-highlighting: color the hovered line.
  useEffect(() => {
    const view = editorRef.current?.view;
    if (!view) return;
    view.dispatch({ effects: setHighlightedLine.of(highlightedLine) });
  }, [highlightedLine]);

  // Click-to-jump: move the cursor to the requested position and scroll to it.
  useEffect(() => {
    const view = editorRef.current?.view;
    if (!view || jumpTarget === null) return;
    const position = positionOf(view.state.doc, jumpTarget.line, jumpTarget.column);
    view.dispatch({
      selection: { anchor: position },
      effects: EditorView.scrollIntoView(position, { y: "center" }),
    });
    view.focus();
  }, [jumpTarget]);

  const onUpdate = (update: ViewUpdate) => {
    if (!update.selectionSet && !update.docChanged) return;
    const head = update.state.selection.main.head;
    const line = update.state.doc.lineAt(head);
    setCursor({ line: line.number, column: head - line.from + 1 });
  };

  const lineCount = value.split("\n").length;
  const errorCount = diagnostics.filter((d) => d.severity === "error").length;

  return (
    <section
      aria-label="Source editor"
      className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-line bg-panel/95 backdrop-blur-md"
    >
      <div className="flex h-11 shrink-0 items-center gap-2 border-b border-line pr-2 pl-4">
        <FileCode size={16} aria-hidden className="text-sky-400" />
        <span className="font-mono text-[13px] text-ink">{LANGUAGE_INFO[language].fileName}</span>
        {errorCount > 0 && (
          <span className="rounded-full bg-err/15 px-2 text-xs leading-5 font-medium text-err">
            {errorCount} error(s)
          </span>
        )}
        <span className="ml-auto rounded-md border border-line bg-raised px-2 py-0.5 font-mono text-xs text-ink-2">
          Ln {cursor.line}, Col {cursor.column} · {lineCount} lines
        </span>
        <IconButton
          label="Copy source"
          icon={<Copy size={15} aria-hidden />}
          onClick={() => {
            copyText(value);
            showToast("Source copied to the clipboard.", "success");
          }}
        />
        <IconButton
          label="Clear editor"
          icon={<Eraser size={15} aria-hidden />}
          onClick={props.onClear}
        />
      </div>
      <div className="min-h-0 flex-1">
        <CodeMirror
          ref={editorRef}
          value={value}
          onChange={onChange}
          onUpdate={onUpdate}
          theme="none"
          height="100%"
          className="h-full"
          extensions={extensions}
          basicSetup={{
            lineNumbers: true,
            foldGutter: false,
            autocompletion: false,
            highlightActiveLine: true,
            highlightActiveLineGutter: true,
            bracketMatching: true,
            closeBrackets: false,
            syntaxHighlighting: false,
          }}
        />
      </div>
    </section>
  );
}
