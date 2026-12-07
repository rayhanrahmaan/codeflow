/**
 * Phase 2 panel: syntax status, the syntax errors with recovery notes, a
 * collapsible parse-trace viewer, and a drawer with the grammar (taken from
 * docs/grammar.md so it always matches the documentation).
 */
import { useState } from "react";
import type { CompilationResult, ParseTraceEntry, TraceAction } from "../../compiler";
import grammarMarkdown from "../../../docs/grammar.md?raw";
import DiagnosticList from "../DiagnosticList";
import type { SourceLinkProps } from "../uiTypes";
import { SectionTitle, ShowMore, StatusBanner, ToolButton } from "./PanelParts";
import { firstCodeBlock, PAGE_SIZE } from "./panelUtils";

interface ParserPanelProps extends SourceLinkProps {
  result: CompilationResult;
}

const GRAMMAR = firstCodeBlock(grammarMarkdown);

const ACTION_STYLES: Record<TraceAction, string> = {
  enter: "text-sky-300",
  exit: "text-ink-3",
  match: "text-emerald-300",
  error: "text-rose-300 font-semibold",
  recover: "text-amber-300",
};

/** One trace line, e.g. "→ whileStatement", "✓ match 'while'", "✗ Expected ';' ...". */
function describeEntry(entry: ParseTraceEntry): string {
  switch (entry.action) {
    case "enter":
      return `→ ${entry.rule}`;
    case "exit":
      return `← ${entry.rule}`;
    case "match":
      return `✓ match '${entry.token ?? ""}'`;
    case "error":
      return `✗ ${entry.message ?? "error"}`;
    case "recover":
      return `↻ ${entry.message ?? "recovered"}`;
  }
}

export default function ParserPanel({ result, onHoverLine, onJumpTo }: ParserPanelProps) {
  const [showGrammar, setShowGrammar] = useState(false);
  const [ruleFilter, setRuleFilter] = useState("all");
  const [limit, setLimit] = useState(PAGE_SIZE);

  const trace = result.parseTrace;
  const recoveries = trace.filter((entry) => entry.action === "recover");
  const rules = [
    ...new Set(trace.map((entry) => entry.rule).filter((rule) => rule !== undefined)),
  ].sort();
  const visible = ruleFilter === "all" ? trace : trace.filter((entry) => entry.rule === ruleFilter);

  return (
    <div className="flex min-h-full">
      <div className="min-w-0 flex-1">
        <div className="flex items-start">
          <div className="flex-1">
            {result.syntaxErrors.length === 0 ? (
              <StatusBanner tone="ok">
                ✅ Syntax valid: the program conforms to the grammar.
              </StatusBanner>
            ) : (
              <StatusBanner tone="error">
                ❌ {result.syntaxErrors.length} syntax error(s). Panic-mode recovery continued after
                each one.
              </StatusBanner>
            )}
          </div>
          <div className="p-3">
            <ToolButton onClick={() => setShowGrammar(!showGrammar)} active={showGrammar}>
              Grammar
            </ToolButton>
          </div>
        </div>

        {result.syntaxErrors.length > 0 && (
          <>
            <SectionTitle>Syntax errors</SectionTitle>
            <DiagnosticList
              diagnostics={result.syntaxErrors}
              emptyMessage=""
              onHoverLine={onHoverLine}
              onJumpTo={onJumpTo}
            />
            <SectionTitle>Recovery</SectionTitle>
            <ul className="px-3 font-mono text-xs text-amber-300">
              {recoveries.map((entry, index) => (
                <li key={index}>
                  Line {entry.line}: {entry.message}
                </li>
              ))}
            </ul>
          </>
        )}

        <details className="mt-2" open>
          <summary className="cursor-pointer px-3 py-1 text-xs font-semibold uppercase tracking-wide text-ink-2">
            Parse trace ({trace.length} steps{result.parseTraceTruncated ? ", truncated" : ""})
          </summary>
          <div className="px-3 py-1 text-xs">
            <label className="text-ink-2">
              Rule{" "}
              <select
                value={ruleFilter}
                onChange={(event) => setRuleFilter(event.target.value)}
                className="rounded border border-line-strong bg-raised px-1 text-ink"
              >
                <option value="all">all rules</option>
                {rules.map((rule) => (
                  <option key={rule} value={rule}>
                    {rule}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <ol className="font-mono text-xs">
            {visible.slice(0, limit).map((entry, index) => (
              <li
                key={index}
                className={`cursor-pointer whitespace-pre px-3 hover:bg-raised ${ACTION_STYLES[entry.action]}`}
                style={{ paddingLeft: `${12 + entry.depth * 14}px` }}
                onMouseEnter={() => onHoverLine(entry.line)}
                onMouseLeave={() => onHoverLine(null)}
                onClick={() => onJumpTo(entry.line, 1)}
              >
                {describeEntry(entry)}
                <span className="ml-2 text-ink-3">line {entry.line}</span>
              </li>
            ))}
          </ol>
          <ShowMore
            shown={Math.min(limit, visible.length)}
            total={visible.length}
            onShowMore={() => setLimit(limit + PAGE_SIZE)}
          />
        </details>
      </div>

      {showGrammar && (
        <aside className="w-80 shrink-0 border-l border-line bg-app p-3" aria-label="Grammar">
          <p className="mb-2 text-xs font-semibold text-ink-2">
            Grammar (EBNF), from docs/grammar.md
          </p>
          <pre className="overflow-auto text-[11px] leading-snug text-ink-2">{GRAMMAR}</pre>
        </aside>
      )}
    </div>
  );
}
