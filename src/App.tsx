/**
 * The dashboard. App only holds UI state and calls `compile()`; every
 * compiler phase lives in src/compiler/, and the components only display
 * the CompilationResult.
 *
 *   Header         language switch, sample selector, Compile, auto-compile, Reset, team badge
 *   PipelineBar    six phase cards with status, error count, timing, walkthrough
 *   SplitPane      CodeEditor + RunPanel (left) | PhaseTabs (right), resizable
 *                  RunPanel: stdin box, Run, Output (the VM runs the TAC)
 *   ConsoleDrawer  bottom: every diagnostic, click to jump to the line
 */
import { useCallback, useEffect, useState } from "react";
import {
  compile,
  DEFAULT_LANGUAGE,
  type CompilationResult,
  type Language,
  type RunResult,
} from "./compiler";
import { AUTO_COMPILE_DELAY_MS } from "./config";
import {
  DEFAULT_SAMPLE,
  findSample,
  firstSample,
  LANGUAGE_SAMPLES,
  type SampleProgram,
} from "./samples";
import CodeEditor from "./components/editor/CodeEditor";
import Header from "./components/Header";
import ConsoleDrawer from "./components/layout/ConsoleDrawer";
import SplitPane from "./components/layout/SplitPane";
import PhaseTabs from "./components/PhaseTabs";
import RunPanel from "./components/RunPanel";
import PipelineBar from "./components/pipeline/PipelineBar";
import { useToast } from "./components/ui/toastContext";
import { useGlobalShortcuts } from "./components/useGlobalShortcuts";
import { applyTheme, preferredTheme, type Theme } from "./components/theme";
import { PHASE_TABS, type JumpTarget, type TabId } from "./components/uiTypes";

/** What the last run was given, to tell when the Output is stale. */
interface RunInput {
  source: string;
  stdin: string;
}

export default function App() {
  const [language, setLanguage] = useState<Language>(DEFAULT_LANGUAGE);
  const [sample, setSample] = useState<SampleProgram>(DEFAULT_SAMPLE);
  const [source, setSource] = useState(DEFAULT_SAMPLE.source);
  const [result, setResult] = useState<CompilationResult>(() =>
    compile(DEFAULT_SAMPLE.source, DEFAULT_LANGUAGE),
  );
  /** The program's input (stdin box), the last run and what that run was given. */
  const [stdin, setStdin] = useState(DEFAULT_SAMPLE.stdin);
  const [run, setRun] = useState<RunResult | null>(null);
  const [runInput, setRunInput] = useState<RunInput | null>(null);
  const [autoCompile, setAutoCompile] = useState(true);
  const [activeTab, setActiveTab] = useState<TabId>("lexer");
  const [highlightedLine, setHighlightedLine] = useState<number | null>(null);
  const [jumpTarget, setJumpTarget] = useState<JumpTarget | null>(null);
  /** Bumped on every explicit compile to replay the pipeline animations. */
  const [flashId, setFlashId] = useState(0);
  const showToast = useToast();
  /** Dark/light theme: session memory only, starts from the OS preference. */
  const [theme, setTheme] = useState<Theme>(preferredTheme);
  /** Background grid on/off: session memory only, on by default. */
  const [showGrid, setShowGrid] = useState(true);

  useEffect(() => applyTheme(theme), [theme]);

  // Auto-compile: recompile 300 ms after the user stops typing.
  useEffect(() => {
    if (!autoCompile || source === result.source) return;
    const timer = setTimeout(() => setResult(compile(source, language)), AUTO_COMPILE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [source, language, autoCompile, result.source]);

  /** Compiles `text` now, replays the pipeline animations and reports the outcome. */
  const compileNow = useCallback(
    (text: string, mode: Language, announce: boolean) => {
      const next = compile(text, mode);
      setResult(next);
      setFlashId((id) => id + 1);
      if (!announce) return;
      const errors =
        next.lexicalErrors.length + next.syntaxErrors.length + next.semanticErrors.length;
      if (errors === 0) {
        showToast(`Compiled: ${(next.tac ?? []).length} TAC instruction(s) generated.`, "success");
      } else {
        showToast(`Compilation failed with ${errors} error(s).`, "error");
      }
    },
    [showToast],
  );

  /** Compiles and runs the editor's program on the VM with the stdin box as input. */
  const runNow = () => {
    const next = compile(source, language, { run: true, stdin });
    setResult(next);
    setRun(next.run ?? null);
    setRunInput({ source, stdin });
    setFlashId((id) => id + 1);
  };

  const loadSample = (next: SampleProgram) => {
    setLanguage(next.language);
    setSample(next);
    setSource(next.source);
    setStdin(next.stdin);
    setRun(null);
    setRunInput(null);
    setHighlightedLine(null);
    compileNow(next.source, next.language, false);
  };

  const selectLanguage = (next: Language) => {
    if (next !== language) loadSample(firstSample(next));
  };

  const selectSample = (id: string) => {
    const next = findSample(id, language);
    if (next !== undefined) loadSample(next);
  };

  const randomSample = () => {
    const others = LANGUAGE_SAMPLES[language].filter((candidate) => candidate.id !== sample.id);
    const next = others[Math.floor(Math.random() * others.length)];
    if (next !== undefined) loadSample(next);
  };

  const jumpTo = useCallback((line: number, column: number) => {
    setJumpTarget((previous) => ({ line, column, requestId: (previous?.requestId ?? 0) + 1 }));
  }, []);

  useGlobalShortcuts({
    onCompile: () => compileNow(source, language, true),
    onRun: runNow,
    onSelectPhase: (phase) => setActiveTab(PHASE_TABS[phase]),
  });

  const allDiagnostics = [
    ...result.lexicalErrors,
    ...result.syntaxErrors,
    ...result.semanticErrors,
    ...result.semanticWarnings,
  ];

  return (
    <>
      {/* Fixed background grid (z 0) below the app content (z 1). */}
      {showGrid && <div aria-hidden data-testid="app-grid" className="app-grid" />}
      <div className="app-content flex min-h-screen flex-col text-ink lg:h-screen">
        <Header
          language={language}
          onSelectLanguage={selectLanguage}
          selectedSample={sample}
          onSelectSample={selectSample}
          onCompile={() => compileNow(source, language, true)}
          autoCompile={autoCompile}
          onToggleAutoCompile={setAutoCompile}
          onReset={() => loadSample(sample)}
          onRandomSample={randomSample}
          theme={theme}
          onToggleTheme={() => setTheme(theme === "dark" ? "light" : "dark")}
          showGrid={showGrid}
          onToggleGrid={() => setShowGrid(!showGrid)}
          isStale={source !== result.source}
        />
        <PipelineBar
          result={result}
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          flashId={flashId}
        />

        <main className="flex min-h-0 flex-1 flex-col">
          <SplitPane
            left={
              <>
                <CodeEditor
                  value={source}
                  onChange={setSource}
                  onClear={() => setSource("")}
                  language={language}
                  dark={theme === "dark"}
                  diagnostics={allDiagnostics}
                  tokens={result.tokens}
                  highlightedLine={highlightedLine}
                  jumpTarget={jumpTarget}
                />
                <RunPanel
                  stdin={stdin}
                  onChangeStdin={setStdin}
                  onRun={runNow}
                  run={run}
                  isStale={runInput?.source !== source || runInput.stdin !== stdin}
                />
              </>
            }
            right={
              <PhaseTabs
                result={result}
                activeTab={activeTab}
                onSelectTab={setActiveTab}
                onHoverLine={setHighlightedLine}
                onJumpTo={jumpTo}
              />
            }
          />
        </main>

        <ConsoleDrawer result={result} onHoverLine={setHighlightedLine} onJumpTo={jumpTo} />
      </div>
    </>
  );
}
