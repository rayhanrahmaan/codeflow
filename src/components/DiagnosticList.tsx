/**
 * A list of diagnostics. Each row reads like the manual's format
 * ("[Line 7:5] Semantic Error SEM001: ...") but is split into a position chip,
 * a phase/severity label, a code badge and the message. Hovering a row
 * highlights its source line; clicking it moves the editor cursor there.
 */
import { CircleCheck, CircleX, TriangleExclamationPoint } from "lucide-react";
import type { Diagnostic } from "../compiler";
import { STATUS_COLORS } from "./phaseMeta";
import type { SourceLinkProps } from "./uiTypes";

interface DiagnosticListProps extends SourceLinkProps {
  diagnostics: readonly Diagnostic[];
  emptyMessage: string;
}

const PHASE_LABELS: Record<Diagnostic["phase"], string> = {
  lexical: "Lexical",
  syntax: "Syntax",
  semantic: "Semantic",
};

/** Clickable diagnostic rows, or a green "all clear" line when empty. */
export default function DiagnosticList(props: DiagnosticListProps) {
  const { diagnostics, emptyMessage, onHoverLine, onJumpTo } = props;
  if (diagnostics.length === 0) {
    return (
      <p className="flex items-center gap-2 px-4 py-3 text-sm text-ok">
        <CircleCheck size={16} aria-hidden />
        {emptyMessage}
      </p>
    );
  }
  return (
    <ul className="divide-y divide-line">
      {diagnostics.map((diagnostic, index) => {
        const isError = diagnostic.severity === "error";
        const color = isError ? STATUS_COLORS.error : STATUS_COLORS.warning;
        return (
          <li key={`${diagnostic.code}-${diagnostic.line}-${diagnostic.column}-${index}`}>
            <button
              type="button"
              className="flex w-full items-start gap-3 px-4 py-2 text-left transition-colors duration-150 hover:bg-raised focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-sky-400"
              onMouseEnter={() => onHoverLine(diagnostic.line)}
              onMouseLeave={() => onHoverLine(null)}
              onClick={() => onJumpTo(diagnostic.line, diagnostic.column)}
            >
              <span className="mt-0.5 flex shrink-0" style={{ color }}>
                {isError ? (
                  <CircleX size={16} aria-hidden />
                ) : (
                  <TriangleExclamationPoint size={16} aria-hidden />
                )}
              </span>
              <span className="min-w-0 flex-1 text-sm leading-6">
                <span className="mr-2 rounded-md border border-line bg-raised px-1.5 py-0.5 font-mono text-xs text-ink-2">
                  [Line {diagnostic.line}:{diagnostic.column}]
                </span>{" "}
                <span className="text-ink-3">
                  {PHASE_LABELS[diagnostic.phase]} {isError ? "Error" : "Warning"}
                </span>{" "}
                <span className="font-mono text-xs font-semibold" style={{ color }}>
                  {`${diagnostic.code}:`}
                </span>{" "}
                <span className="text-ink">{diagnostic.message}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
