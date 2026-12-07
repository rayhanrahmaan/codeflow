/**
 * The source code editor. CodeMirror 6 is used ONLY as a text editor:
 * highlighting comes from our own lexer (miniLanguage.ts) and the error
 * underlines/gutter markers come from our own Diagnostics.
 */
import { useEffect, useMemo, useRef } from "react";
import CodeMirror, { EditorView, type ReactCodeMirrorRef } from "@uiw/react-codemirror";
import { lintGutter, setDiagnostics } from "@codemirror/lint";
import type { Diagnostic, Token } from "../../compiler";
import type { JumpTarget } from "../uiTypes";
import { positionOf, toLintDiagnostics } from "./editorPositions";
import { highlightedLineField, miniLanguageHighlighting, setHighlightedLine } from "./miniLanguage";

interface CodeEditorProps {
  value: string;
  onChange: (value: string) => void;
  /** Diagnostics to underline (from the last compilation). */
  diagnostics: readonly Diagnostic[];
  /** Tokens of the last compilation, used to size the underlines. */
  tokens: readonly Token[];
  /** Line to highlight (cross-highlighting), or null. */
  highlightedLine: number | null;
  /** Latest request to move the cursor, or null. */
  jumpTarget: JumpTarget | null;
}

export default function CodeEditor(props: CodeEditorProps) {
  const { value, onChange, diagnostics, tokens, highlightedLine, jumpTarget } = props;
  const editorRef = useRef<ReactCodeMirrorRef>(null);

  const extensions = useMemo(
    () => [miniLanguageHighlighting, highlightedLineField, lintGutter(), EditorView.lineWrapping],
    [],
  );

  // Show the compiler's diagnostics as underlines and gutter markers.
  useEffect(() => {
    const view = editorRef.current?.view;
    if (!view) return;
    const lint = toLintDiagnostics(view.state.doc, diagnostics, tokens);
    view.dispatch(setDiagnostics(view.state, lint));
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

  return (
    <CodeMirror
      ref={editorRef}
      value={value}
      onChange={onChange}
      theme="dark"
      height="100%"
      className="h-full text-sm"
      extensions={extensions}
      basicSetup={{
        lineNumbers: true,
        foldGutter: false,
        autocompletion: false,
        highlightActiveLine: true,
        bracketMatching: true,
        closeBrackets: false,
        syntaxHighlighting: false,
      }}
    />
  );
}
