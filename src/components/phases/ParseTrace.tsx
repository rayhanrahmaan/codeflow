/**
 * The parse-trace viewer: one row per parser step, colored by action
 * (enter violet, match emerald, exit gray, error red, recover amber), indented
 * by call depth with vertical guides, and filterable by grammar rule.
 */
import { useState } from "react";
import type { ParseTraceEntry, TraceAction } from "../../compiler";
import Select from "../ui/Select";
import type { SourceLinkProps } from "../uiTypes";
import { ShowMore } from "./PanelParts";
import { PAGE_SIZE } from "./panelUtils";

interface ParseTraceProps extends SourceLinkProps {
  trace: readonly ParseTraceEntry[];
  truncated: boolean;
}

/** Width of one indentation level, in pixels. */
const INDENT_PX = 16;

const ACTION_COLORS: Record<TraceAction, string> = {
  enter: "var(--color-parser)",
  match: "var(--color-ok)",
  exit: "var(--color-ink-3)",
  error: "var(--color-err)",
  recover: "var(--color-warn)",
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

/** Trace list with a rule filter and a color legend. */
export default function ParseTrace({ trace, truncated, onHoverLine, onJumpTo }: ParseTraceProps) {
  const [ruleFilter, setRuleFilter] = useState("all");
  const [limit, setLimit] = useState(PAGE_SIZE);

  const rules = [
    ...new Set(trace.map((entry) => entry.rule).filter((rule) => rule !== undefined)),
  ].sort();
  const visible = ruleFilter === "all" ? trace : trace.filter((entry) => entry.rule === ruleFilter);
  const ruleGroups = [
    {
      label: "Grammar rule",
      color: "var(--color-parser)",
      options: [
        { value: "all", label: "All rules", description: `${trace.length} steps` },
        ...rules.map((rule) => ({
          value: rule,
          label: rule,
          description: `${trace.filter((entry) => entry.rule === rule).length} steps`,
        })),
      ],
    },
  ];

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3 px-4 pb-3">
        <Select
          ariaLabel="Filter the trace by grammar rule"
          value={ruleFilter}
          groups={ruleGroups}
          onChange={setRuleFilter}
          className="w-56"
        />
        <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs" aria-label="Legend">
          {(Object.keys(ACTION_COLORS) as TraceAction[]).map((action) => (
            <li key={action} className="flex items-center gap-1.5 text-ink-2">
              <span
                aria-hidden
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: ACTION_COLORS[action] }}
              />
              {action}
            </li>
          ))}
        </ul>
        {truncated && (
          <span className="rounded-md bg-warn/10 px-2 py-0.5 text-xs font-medium text-warn">
            truncated
          </span>
        )}
      </div>

      <ol className="border-t border-line font-mono text-[13px]">
        {visible.slice(0, limit).map((entry, index) => {
          const indent = entry.depth * INDENT_PX;
          const isError = entry.action === "error";
          return (
            <li
              key={index}
              className={`flex h-7 cursor-pointer items-center gap-3 pr-4 whitespace-pre transition-colors duration-100 hover:bg-raised ${
                isError ? "bg-err/10 font-semibold" : ""
              }`}
              style={{
                paddingLeft: `${16 + indent}px`,
                color: ACTION_COLORS[entry.action],
                // Vertical indentation guides, one per depth level.
                backgroundImage:
                  indent > 0
                    ? `repeating-linear-gradient(90deg, var(--color-line) 0 1px, transparent 1px ${INDENT_PX}px)`
                    : undefined,
                backgroundSize: `${indent}px 100%`,
                backgroundPosition: "20px 0",
                backgroundRepeat: "no-repeat",
              }}
              onMouseEnter={() => onHoverLine(entry.line)}
              onMouseLeave={() => onHoverLine(null)}
              onClick={() => onJumpTo(entry.line, 1)}
            >
              <span className="min-w-0 flex-1 truncate">{describeEntry(entry)}</span>
              <span className="shrink-0 text-xs text-ink-3">line {entry.line}</span>
            </li>
          );
        })}
      </ol>
      {visible.length === 0 && (
        <p className="px-4 py-6 text-center text-sm text-ink-3">No steps for this rule.</p>
      )}
      <ShowMore
        shown={Math.min(limit, visible.length)}
        total={visible.length}
        onShowMore={() => setLimit(limit + PAGE_SIZE)}
      />
    </div>
  );
}
