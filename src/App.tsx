/**
 * The dashboard. App only holds UI state and calls `compile()`; every
 * compiler phase lives in src/compiler/, and the components only display
 * the CompilationResult.
 *
 *   Header        sample selector, Compile, auto-compile, Reset, team name
 *   PipelineBar   six phase pills with status, error count and timing
 *   CodeEditor    left pane (our own highlighting and error marks)
 *   PhaseTabs     right pane (one tab per phase + all diagnostics)
 *   ConsolePanel  bottom: every diagnostic, click to jump to the line
 */
import { useCallback, useEffect, useState } from "react";
import { compile, type CompilationResult } from "./compiler";
import { AUTO_COMPILE_DELAY_MS } from "./config";
import { DEFAULT_SAMPLE, findSample, type SampleProgram } from "./samples";
import CodeEditor from "./components/editor/CodeEditor";
import ConsolePanel from "./components/ConsolePanel";
import Header from "./components/Header";
import PhaseTabs from "./components/PhaseTabs";
import PipelineBar from "./components/PipelineBar";
import type { JumpTarget, TabId } from "./components/uiTypes";

export default function App() {
  const [sample, setSample] = useState<SampleProgram>(DEFAULT_SAMPLE);
  const [source, setSource] = useState(DEFAULT_SAMPLE.source);
  const [result, setResult] = useState<CompilationResult>(() => compile(DEFAULT_SAMPLE.source));
  const [autoCompile, setAutoCompile] = useState(true);
  const [activeTab, setActiveTab] = useState<TabId>("lexer");
  const [highlightedLine, setHighlightedLine] = useState<number | null>(null);
  const [jumpTarget, setJumpTarget] = useState<JumpTarget | null>(null);

  // Auto-compile: recompile 300 ms after the user stops typing.
  useEffect(() => {
    if (!autoCompile || source === result.source) return;
    const timer = setTimeout(() => setResult(compile(source)), AUTO_COMPILE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [source, autoCompile, result.source]);

  /** Loads a sample program and compiles it immediately. */
  const loadSource = useCallback((text: string) => {
    setSource(text);
    setResult(compile(text));
    setHighlightedLine(null);
  }, []);

  const selectSample = (id: string) => {
    const next = findSample(id);
    if (next === undefined) return;
    setSample(next);
    loadSource(next.source);
  };

  const jumpTo = useCallback((line: number, column: number) => {
    setJumpTarget((previous) => ({ line, column, requestId: (previous?.requestId ?? 0) + 1 }));
  }, []);

  const allDiagnostics = [
    ...result.lexicalErrors,
    ...result.syntaxErrors,
    ...result.semanticErrors,
    ...result.semanticWarnings,
  ];

  return (
    <div className="flex h-screen flex-col bg-slate-950 text-slate-100">
      <Header
        selectedSample={sample}
        onSelectSample={selectSample}
        onCompile={() => setResult(compile(source))}
        autoCompile={autoCompile}
        onToggleAutoCompile={setAutoCompile}
        onReset={() => loadSource(sample.source)}
        isStale={source !== result.source}
      />
      <PipelineBar result={result} activeTab={activeTab} onSelectTab={setActiveTab} />

      <main className="grid min-h-0 flex-1 grid-cols-1 grid-rows-2 lg:grid-cols-2 lg:grid-rows-1">
        <section
          aria-label="Source editor"
          className="min-h-0 overflow-hidden border-slate-800 lg:border-r"
        >
          <CodeEditor
            value={source}
            onChange={setSource}
            diagnostics={allDiagnostics}
            tokens={result.tokens}
            highlightedLine={highlightedLine}
            jumpTarget={jumpTarget}
          />
        </section>
        <PhaseTabs
          result={result}
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          onHoverLine={setHighlightedLine}
          onJumpTo={jumpTo}
        />
      </main>

      <div className="h-40 shrink-0">
        <ConsolePanel result={result} onHoverLine={setHighlightedLine} onJumpTo={jumpTo} />
      </div>
    </div>
  );
}
