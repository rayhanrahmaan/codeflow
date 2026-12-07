/**
 * A list of diagnostics in the manual's format
 * ("[Line 7:5] Semantic Error SEM001: ..."). Hovering a row highlights its
 * source line; clicking it moves the editor cursor there.
 */
import { formatDiagnostic, type Diagnostic } from "../compiler";
import type { SourceLinkProps } from "./uiTypes";

interface DiagnosticListProps extends SourceLinkProps {
  diagnostics: readonly Diagnostic[];
  emptyMessage: string;
}

export default function DiagnosticList(props: DiagnosticListProps) {
  const { diagnostics, emptyMessage, onHoverLine, onJumpTo } = props;
  if (diagnostics.length === 0) {
    return <p className="px-3 py-2 text-sm text-emerald-400">{emptyMessage}</p>;
  }
  return (
    <ul className="font-mono text-xs">
      {diagnostics.map((diagnostic, index) => (
        <li key={`${diagnostic.code}-${diagnostic.line}-${diagnostic.column}-${index}`}>
          <button
            type="button"
            className={`w-full px-3 py-1 text-left hover:bg-slate-800 ${
              diagnostic.severity === "error" ? "text-rose-300" : "text-amber-300"
            }`}
            onMouseEnter={() => onHoverLine(diagnostic.line)}
            onMouseLeave={() => onHoverLine(null)}
            onClick={() => onJumpTo(diagnostic.line, diagnostic.column)}
          >
            {formatDiagnostic(diagnostic)}
          </button>
        </li>
      ))}
    </ul>
  );
}
