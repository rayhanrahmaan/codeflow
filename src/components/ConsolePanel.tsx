/** Bottom console: every diagnostic of the last compilation, sorted by position. */
import { sortDiagnostics, type CompilationResult } from "../compiler";
import DiagnosticList from "./DiagnosticList";
import type { SourceLinkProps } from "./uiTypes";

interface ConsolePanelProps extends SourceLinkProps {
  result: CompilationResult;
}

export default function ConsolePanel({ result, onHoverLine, onJumpTo }: ConsolePanelProps) {
  const all = sortDiagnostics([
    ...result.lexicalErrors,
    ...result.syntaxErrors,
    ...result.semanticErrors,
    ...result.semanticWarnings,
  ]);
  const errorCount = all.filter((d) => d.severity === "error").length;
  const warningCount = all.length - errorCount;
  const verdict =
    errorCount === 0 ? "Compilation succeeded." : "Compilation failed: TAC generation skipped.";

  return (
    <section
      aria-label="Console"
      className="flex min-h-0 flex-col border-t border-slate-800 bg-slate-950"
    >
      <div className="flex items-center gap-3 border-b border-slate-800 px-3 py-1 text-xs text-slate-400">
        <span className="font-semibold text-slate-300">Console</span>
        <span>
          {errorCount} error(s), {warningCount} warning(s)
        </span>
        <span className={errorCount === 0 ? "text-emerald-400" : "text-rose-400"}>{verdict}</span>
        <span className="ml-auto">total {result.timingsMs.total.toFixed(2)} ms</span>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        <DiagnosticList
          diagnostics={all}
          emptyMessage="No errors or warnings."
          onHoverLine={onHoverLine}
          onJumpTo={onJumpTo}
        />
      </div>
    </section>
  );
}
