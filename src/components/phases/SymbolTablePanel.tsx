/**
 * Phase 4 panel: every declared variable, grouped by scope
 * (Name | Type | Scope ID | Nesting Level | Parent Scope | Line Declared),
 * plus a nested "scope tree" showing which scope contains which variables.
 * Closed scopes are included: the table shows the whole program. Scope chips
 * filter the table to one scope.
 */
import { useState } from "react";
import type { CompilationResult, ScopeSnapshot } from "../../compiler";
import { symbolTableErrors } from "../../compiler";
import DiagnosticList from "../DiagnosticList";
import Badge from "../ui/Badge";
import type { SourceLinkProps } from "../uiTypes";
import { PanelHeader, SectionTitle, StatusBanner } from "./PanelParts";
import { TYPE_COLORS } from "./panelUtils";

interface SymbolTablePanelProps extends SourceLinkProps {
  result: CompilationResult;
}

const COLUMNS = ["Name", "Type", "Scope ID", "Nesting Level", "Parent Scope", "Line Declared"];

/** "lines 7-10" for a closed scope, "from line 1" for one that never closes (global). */
function scopeLines(scope: ScopeSnapshot): string {
  return scope.closeLine === null
    ? `from line ${scope.openLine}`
    : `lines ${scope.openLine}-${scope.closeLine}`;
}

function scopeTitle(scope: ScopeSnapshot): string {
  const kind = scope.id === 0 ? "global" : "block";
  return `Scope #${scope.id} (${kind}, level ${scope.level}, ${scopeLines(scope)})`;
}

/** Color of the type badge for a variable type. */
function typeColor(type: string): string {
  return TYPE_COLORS[type] ?? "var(--color-ink-2)";
}

/** The Symbol Table tab. */
export default function SymbolTablePanel({ result, onHoverLine, onJumpTo }: SymbolTablePanelProps) {
  const [scopeFilter, setScopeFilter] = useState<number | null>(null);
  const { scopes } = result.symbolTable;
  const errors = symbolTableErrors(result.semanticErrors);
  const variableCount = scopes.reduce((sum, scope) => sum + scope.entries.length, 0);
  const shownScopes = scopes.filter((scope) => scopeFilter === null || scope.id === scopeFilter);

  return (
    <div>
      <PanelHeader tab="symbols" title="Symbol Table" />
      {errors.length === 0 ? (
        <StatusBanner tone="ok">
          {variableCount} variable(s) in {scopes.length} scope(s); no declaration or scope errors.
        </StatusBanner>
      ) : (
        <StatusBanner tone="error">{errors.length} declaration/scope error(s).</StatusBanner>
      )}

      <div className="flex flex-wrap items-center gap-2 px-4 pb-3" aria-label="Filter by scope">
        {[null, ...scopes.map((scope) => scope.id)].map((id) => {
          const active = scopeFilter === id;
          return (
            <button
              key={id ?? "all"}
              type="button"
              aria-pressed={active}
              onClick={() => setScopeFilter(id)}
              className={`h-8 rounded-full border px-3 font-mono text-[13px] transition-all duration-150 hover:-translate-y-px focus-visible:outline-2 focus-visible:outline-sky-400 ${
                active
                  ? "border-symbols bg-symbols text-on-accent"
                  : "border-symbols/35 bg-symbols/10 text-symbols"
              }`}
            >
              {id === null ? "all scopes" : `#${id}`}
            </button>
          );
        })}
      </div>

      <div className="mx-4 overflow-x-auto rounded-xl border border-line">
        <table className="w-full border-separate border-spacing-0 text-sm">
          <thead className="bg-raised text-left">
            <tr>
              {COLUMNS.map((title) => (
                <th
                  key={title}
                  className="border-b border-line px-3 py-2 text-xs font-semibold tracking-wider whitespace-nowrap text-ink-3 uppercase"
                >
                  {title}
                </th>
              ))}
            </tr>
          </thead>
          {shownScopes.map((scope) => (
            <tbody key={scope.id}>
              <tr
                className="cursor-pointer bg-symbols/[0.06] hover:bg-symbols/10"
                onMouseEnter={() => onHoverLine(scope.openLine)}
                onMouseLeave={() => onHoverLine(null)}
                onClick={() => onJumpTo(scope.openLine, 1)}
              >
                <td
                  colSpan={6}
                  className="border-b border-line py-2 pr-3 text-[13px] font-semibold text-symbols"
                  style={{ paddingLeft: `${12 + scope.level * 16}px` }}
                >
                  {scopeTitle(scope)}
                  {scope.entries.length === 0 && (
                    <span className="ml-2 font-normal text-ink-3">no variables</span>
                  )}
                </td>
              </tr>
              {scope.entries.map((entry) => (
                <tr
                  key={`${scope.id}-${entry.name}`}
                  className="h-9 cursor-pointer font-mono text-ink transition-colors duration-100 hover:bg-raised"
                  onMouseEnter={() => onHoverLine(entry.lineDeclared)}
                  onMouseLeave={() => onHoverLine(null)}
                  onClick={() => onJumpTo(entry.lineDeclared, entry.columnDeclared)}
                >
                  <td
                    className="border-b border-line pr-3 font-semibold"
                    style={{ paddingLeft: `${24 + scope.level * 16}px` }}
                  >
                    {entry.name}
                  </td>
                  <td className="border-b border-line px-3">
                    <Badge color={typeColor(entry.type)}>{entry.type}</Badge>
                  </td>
                  <td className="border-b border-line px-3 text-ink-2">#{entry.scopeId}</td>
                  <td className="border-b border-line px-3 text-ink-2">{entry.nestingLevel}</td>
                  <td className="border-b border-line px-3 text-ink-2">
                    {entry.parentScopeId === null ? "-" : `#${entry.parentScopeId}`}
                  </td>
                  <td className="border-b border-line px-3 text-ink-2">{entry.lineDeclared}</td>
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>

      <SectionTitle>Scope tree</SectionTitle>
      <ul className="px-4 pb-3 text-[13px]">
        <ScopeTreeNode scope={scopes[0]} scopes={scopes} onHoverLine={onHoverLine} />
      </ul>

      {errors.length > 0 && (
        <>
          <SectionTitle>Declaration and scope errors</SectionTitle>
          <DiagnosticList
            diagnostics={errors}
            emptyMessage=""
            onHoverLine={onHoverLine}
            onJumpTo={onJumpTo}
          />
        </>
      )}
    </div>
  );
}

interface ScopeTreeNodeProps {
  scope: ScopeSnapshot;
  scopes: readonly ScopeSnapshot[];
  onHoverLine: (line: number | null) => void;
}

/** One scope with its variables, and its child scopes nested below it. */
function ScopeTreeNode({ scope, scopes, onHoverLine }: ScopeTreeNodeProps) {
  const children = scopes.filter((other) => other.parentId === scope.id);
  return (
    <li className="py-0.5">
      <div
        className="flex flex-wrap items-center gap-2 rounded-lg px-2 py-1 hover:bg-raised"
        onMouseEnter={() => onHoverLine(scope.openLine)}
        onMouseLeave={() => onHoverLine(null)}
      >
        <span className="rounded-md bg-symbols/15 px-1.5 font-mono text-xs leading-5 font-semibold text-symbols">
          #{scope.id}
        </span>{" "}
        <span className="text-ink-3">({scopeLines(scope)})</span>{" "}
        {scope.entries.length === 0 ? (
          <span className="text-ink-3">no variables</span>
        ) : (
          scope.entries.map((entry, index) => (
            <span key={entry.name} className="font-mono text-ink">
              {entry.name}:{" "}
              <span style={{ color: typeColor(entry.type) }}>
                {entry.type}
                {index < scope.entries.length - 1 ? "," : ""}
              </span>
            </span>
          ))
        )}
      </div>
      {children.length > 0 && (
        <ul className="ml-4 border-l border-line pl-3">
          {children.map((child) => (
            <ScopeTreeNode key={child.id} scope={child} scopes={scopes} onHoverLine={onHoverLine} />
          ))}
        </ul>
      )}
    </li>
  );
}
