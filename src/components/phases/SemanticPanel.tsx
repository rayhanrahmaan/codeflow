/**
 * Phase 5 panel: the validation checklist (one card per semantic rule, ✅ or
 * ❌ with a count), then every semantic error (red) and warning (amber) as a
 * clickable row with a [Line:Col] chip and a short "why" explanation.
 */
import { CircleCheck, CircleX, Lightbulb, TriangleExclamationPoint } from "lucide-react";
import { explainDiagnostic, type CompilationResult, type Diagnostic } from "../../compiler";
import type { SourceLinkProps } from "../uiTypes";
import { PanelHeader, SectionTitle, StatusBanner } from "./PanelParts";

interface SemanticPanelProps extends SourceLinkProps {
  result: CompilationResult;
}

/** The Semantic tab. */
export default function SemanticPanel({ result, onHoverLine, onJumpTo }: SemanticPanelProps) {
  const errors = result.semanticErrors;
  const warnings = result.semanticWarnings;
  return (
    <div>
      <PanelHeader tab="semantic" title="Semantic Analysis" />
      {errors.length === 0 ? (
        <StatusBanner tone="ok">
          All semantic checks passed ({warnings.length} warning(s)).
        </StatusBanner>
      ) : (
        <StatusBanner tone="error">
          {errors.length} semantic error(s), {warnings.length} warning(s).
        </StatusBanner>
      )}

      <SectionTitle>Validation checklist</SectionTitle>
      <ul className="grid gap-2 px-4 sm:grid-cols-2">
        {result.checklist.map((check) => (
          <li
            key={check.code}
            className={`flex items-start gap-3 rounded-xl border p-3 transition-colors duration-150 ${
              check.passed ? "border-line bg-raised/50" : "border-err/40 bg-err/10"
            }`}
          >
            <span className="text-base leading-6">{check.passed ? "✅" : "❌"}</span>{" "}
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-baseline gap-x-2">
                <span className={`text-sm font-semibold ${check.passed ? "text-ink" : "text-err"}`}>
                  {check.rule}
                </span>{" "}
                <span className="font-mono text-xs text-ink-3">{check.code}</span>
              </span>
              <span className="mt-0.5 block text-xs leading-relaxed text-ink-3">
                {check.description}
              </span>
            </span>
            <span
              className={`shrink-0 rounded-full px-2 text-xs leading-5 font-semibold ${
                check.passed ? "bg-ok/15 text-ok" : "bg-err text-on-accent"
              }`}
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

/** Diagnostics as clickable cards, each followed by its "why" explanation. */
function ExplainedList({ diagnostics, empty, onHoverLine, onJumpTo }: ExplainedListProps) {
  if (diagnostics.length === 0) {
    return (
      <p className="flex items-center gap-2 px-4 py-1 text-sm text-ok">
        <CircleCheck size={16} aria-hidden />
        {empty}
      </p>
    );
  }
  return (
    <ul className="space-y-2 px-4 pb-4">
      {diagnostics.map((diagnostic, index) => {
        const isError = diagnostic.severity === "error";
        const color = isError ? "var(--color-err)" : "var(--color-warn)";
        return (
          <li key={index}>
            <button
              type="button"
              className="w-full rounded-xl border border-line bg-raised/50 px-3.5 py-2.5 text-left transition-all duration-150 hover:-translate-y-px hover:border-line-strong hover:bg-raised focus-visible:outline-2 focus-visible:outline-sky-400"
              style={{ boxShadow: `inset 3px 0 0 ${color}` }}
              onMouseEnter={() => onHoverLine(diagnostic.line)}
              onMouseLeave={() => onHoverLine(null)}
              onClick={() => onJumpTo(diagnostic.line, diagnostic.column)}
            >
              <span className="flex flex-wrap items-center gap-2 text-sm">
                <span className="flex" style={{ color }}>
                  {isError ? (
                    <CircleX size={16} aria-hidden />
                  ) : (
                    <TriangleExclamationPoint size={16} aria-hidden />
                  )}
                </span>
                <span className="rounded-md border border-line bg-panel px-1.5 font-mono text-xs leading-5 text-ink-2">
                  [Line {diagnostic.line}:{diagnostic.column}]
                </span>
                <span className="font-mono text-xs font-semibold" style={{ color }}>
                  {diagnostic.code}
                </span>
                <span className="text-ink">{diagnostic.message}</span>
              </span>
              <span className="mt-1.5 flex items-start gap-1.5 text-[13px] leading-relaxed text-ink-2">
                <Lightbulb size={14} aria-hidden className="mt-[3px] shrink-0 text-warn" />
                <span>Why: {explainDiagnostic(diagnostic.code)}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
