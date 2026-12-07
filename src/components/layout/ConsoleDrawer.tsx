/**
 * Bottom console drawer. Collapsed it is a slim status bar (error and
 * warning counts, verdict, total time); a click expands it to list every
 * diagnostic of the last compilation.
 */
import { useState } from "react";
import { ChevronUp, CircleCheck, CircleX, SquareTerminal } from "lucide-react";
import { sortDiagnostics, type CompilationResult } from "../../compiler";
import DiagnosticList from "../DiagnosticList";
import type { SourceLinkProps } from "../uiTypes";

interface ConsoleDrawerProps extends SourceLinkProps {
  result: CompilationResult;
}

/** The collapsible console at the bottom of the dashboard. */
export default function ConsoleDrawer({ result, onHoverLine, onJumpTo }: ConsoleDrawerProps) {
  const [open, setOpen] = useState(false);
  const all = sortDiagnostics([
    ...result.lexicalErrors,
    ...result.syntaxErrors,
    ...result.semanticErrors,
    ...result.semanticWarnings,
  ]);
  const errorCount = all.filter((d) => d.severity === "error").length;
  const warningCount = all.length - errorCount;
  const succeeded = errorCount === 0;
  const verdict = succeeded
    ? "Compilation succeeded."
    : "Compilation failed: TAC generation skipped.";

  return (
    <section
      aria-label="Console"
      className="shrink-0 border-t border-line bg-panel/80 backdrop-blur-[2px]"
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls="console-body"
        onClick={() => setOpen(!open)}
        className="flex h-10 w-full items-center gap-4 px-5 text-left text-[13px] transition-colors duration-150 hover:bg-raised focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-sky-400"
      >
        <span className="flex items-center gap-2 font-semibold text-ink-2">
          <SquareTerminal size={16} aria-hidden />
          Console
        </span>
        <span
          className="flex items-center gap-1.5"
          style={{ color: errorCount ? "var(--color-err)" : undefined }}
        >
          <span className="h-2 w-2 rounded-full bg-err" aria-hidden />
          {errorCount} error(s)
        </span>
        <span
          className="flex items-center gap-1.5"
          style={{ color: warningCount ? "var(--color-warn)" : undefined }}
        >
          <span className="h-2 w-2 rounded-full bg-warn" aria-hidden />
          {warningCount} warning(s)
        </span>
        <span
          className={`hidden items-center gap-1.5 font-medium sm:flex ${succeeded ? "text-ok" : "text-err"}`}
        >
          {succeeded ? <CircleCheck size={15} aria-hidden /> : <CircleX size={15} aria-hidden />}
          {verdict}
        </span>
        <span className="ml-auto font-mono text-xs text-ink-3">
          total {result.timingsMs.total.toFixed(2)} ms
        </span>
        <ChevronUp
          size={16}
          aria-hidden
          className={`text-ink-3 transition-transform duration-200 ${open ? "" : "rotate-180"}`}
        />
      </button>
      <div
        id="console-body"
        className={`overflow-y-auto border-line transition-[max-height] duration-200 ease-out ${
          open ? "max-h-56 border-t" : "max-h-0"
        }`}
      >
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
