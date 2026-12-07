/**
 * Phase 5 panel: the validation checklist (one row per semantic rule, ✅ or
 * ❌ with a count), then every semantic error (red) and warning (amber) with
 * a short "why" explanation.
 */
import {
  explainDiagnostic,
  formatDiagnostic,
  type CompilationResult,
  type Diagnostic,
} from "../../compiler";
import type { SourceLinkProps } from "../uiTypes";
import { SectionTitle, StatusBanner } from "./PanelParts";

interface SemanticPanelProps extends SourceLinkProps {
  result: CompilationResult;
}

export default function SemanticPanel({ result, onHoverLine, onJumpTo }: SemanticPanelProps) {
  const errors = result.semanticErrors;
  const warnings = result.semanticWarnings;
  return (
    <div>
      {errors.length === 0 ? (
        <StatusBanner tone="ok">
          ✅ All semantic checks passed ({warnings.length} warning(s)).
        </StatusBanner>
      ) : (
        <StatusBanner tone="error">
          ❌ {errors.length} semantic error(s), {warnings.length} warning(s).
        </StatusBanner>
      )}

      <SectionTitle>Validation checklist</SectionTitle>
      <ul className="px-3 text-sm">
        {result.checklist.map((check) => (
          <li key={check.code} className="flex items-baseline gap-2 border-b border-line py-1">
            <span>{check.passed ? "✅" : "❌"}</span>
            <span className={check.passed ? "text-ink" : "text-rose-300"}>{check.rule}</span>
            <span className="font-mono text-xs text-ink-3">{check.code}</span>
            <span className="text-xs text-ink-3">{check.description}</span>
            <span
              className={`ml-auto text-xs ${check.passed ? "text-emerald-400" : "text-rose-300"}`}
            >
              {check.passed ? "passed" : `${check.count} error(s)`}
            </span>
          </li>
        ))}
      </ul>

      <SectionTitle>Errors</SectionTitle>
      <ExplainedList
        diagnostics={errors}
        empty="No semantic errors."
        onHoverLine={onHoverLine}
        onJumpTo={onJumpTo}
      />

      <SectionTitle>Warnings</SectionTitle>
      <ExplainedList
        diagnostics={warnings}
        empty="No warnings."
        onHoverLine={onHoverLine}
        onJumpTo={onJumpTo}
      />
    </div>
  );
}

interface ExplainedListProps extends SourceLinkProps {
  diagnostics: readonly Diagnostic[];
  empty: string;
}

/** Diagnostics, each followed by its "why" explanation. */
function ExplainedList({ diagnostics, empty, onHoverLine, onJumpTo }: ExplainedListProps) {
  if (diagnostics.length === 0) {
    return <p className="px-3 py-1 text-sm text-emerald-400">{empty}</p>;
  }
  return (
    <ul className="px-3 pb-3">
      {diagnostics.map((diagnostic, index) => (
        <li
          key={index}
          className={`mb-1 cursor-pointer rounded border-l-2 px-2 py-1 hover:bg-raised ${
            diagnostic.severity === "error" ? "border-rose-500" : "border-amber-500"
          }`}
          onMouseEnter={() => onHoverLine(diagnostic.line)}
          onMouseLeave={() => onHoverLine(null)}
          onClick={() => onJumpTo(diagnostic.line, diagnostic.column)}
        >
          <div
            className={`font-mono text-xs ${diagnostic.severity === "error" ? "text-rose-300" : "text-amber-300"}`}
          >
            {formatDiagnostic(diagnostic)}
          </div>
          <div className="text-xs text-ink-2">Why: {explainDiagnostic(diagnostic.code)}</div>
        </li>
      ))}
    </ul>
  );
}
