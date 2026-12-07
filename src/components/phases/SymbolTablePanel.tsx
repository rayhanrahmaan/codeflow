/**
 * Phase 4 panel: every declared variable, grouped by scope
 * (Name | Type | Scope ID | Nesting Level | Parent Scope | Line Declared),
 * plus a nested "scope tree" showing which scope contains which variables.
 * Closed scopes are included: the table shows the whole program.
 */
import type { CompilationResult, ScopeSnapshot } from "../../compiler";
import { symbolTableErrors } from "../../compiler";
import DiagnosticList from "../DiagnosticList";
import type { SourceLinkProps } from "../uiTypes";
import { SectionTitle, StatusBanner } from "./PanelParts";

interface SymbolTablePanelProps extends SourceLinkProps {
  result: CompilationResult;
}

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

export default function SymbolTablePanel({ result, onHoverLine, onJumpTo }: SymbolTablePanelProps) {
  const { scopes } = result.symbolTable;
  const errors = symbolTableErrors(result.semanticErrors);
  const variableCount = scopes.reduce((sum, scope) => sum + scope.entries.length, 0);

  return (
    <div>
      {errors.length === 0 ? (
        <StatusBanner tone="ok">
          ✅ {variableCount} variable(s) in {scopes.length} scope(s); no declaration or scope
          errors.
        </StatusBanner>
      ) : (
        <StatusBanner tone="error">❌ {errors.length} declaration/scope error(s).</StatusBanner>
      )}

      <table className="w-full font-mono text-xs">
        <thead className="bg-panel text-left text-ink-2">
          <tr>
            {["Name", "Type", "Scope ID", "Nesting Level", "Parent Scope", "Line Declared"].map(
              (title) => (
                <th key={title} className="px-3 py-1">
                  {title}
                </th>
              ),
            )}
          </tr>
        </thead>
        {scopes.map((scope) => (
          <tbody key={scope.id}>
            <tr
              className="cursor-pointer border-t border-line-strong bg-raised/60 text-ink-2 hover:bg-raised"
              onMouseEnter={() => onHoverLine(scope.openLine)}
              onMouseLeave={() => onHoverLine(null)}
            >
              <td colSpan={6} className="px-3 py-1 font-semibold">
                {scopeTitle(scope)}
                {scope.entries.length === 0 && (
                  <span className="ml-2 font-normal text-ink-3">no variables</span>
                )}
              </td>
            </tr>
            {scope.entries.map((entry) => (
              <tr
                key={`${scope.id}-${entry.name}`}
                className="cursor-pointer border-t border-line text-ink hover:bg-raised"
                onMouseEnter={() => onHoverLine(entry.lineDeclared)}
                onMouseLeave={() => onHoverLine(null)}
                onClick={() => onJumpTo(entry.lineDeclared, entry.columnDeclared)}
              >
                <td className="px-3 py-0.5 text-pink-300">{entry.name}</td>
                <td className="px-3 py-0.5 text-purple-300">{entry.type}</td>
                <td className="px-3 py-0.5">#{entry.scopeId}</td>
                <td className="px-3 py-0.5">{entry.nestingLevel}</td>
                <td className="px-3 py-0.5">
                  {entry.parentScopeId === null ? "-" : `#${entry.parentScopeId}`}
                </td>
                <td className="px-3 py-0.5">{entry.lineDeclared}</td>
              </tr>
            ))}
          </tbody>
        ))}
      </table>

      <SectionTitle>Scope tree</SectionTitle>
      <ul className="px-3 pb-3 font-mono text-xs">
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
  const variables = scope.entries.map((entry) => `${entry.name}: ${entry.type}`).join(", ");
  return (
    <li>
      <div
        className="rounded px-1 hover:bg-raised"
        onMouseEnter={() => onHoverLine(scope.openLine)}
        onMouseLeave={() => onHoverLine(null)}
      >
        <span className="text-sky-300">#{scope.id}</span>{" "}
        <span className="text-ink-3">({scopeLines(scope)})</span>{" "}
        <span className="text-ink">{variables === "" ? "no variables" : variables}</span>
      </div>
      {children.length > 0 && (
        <ul className="ml-3 border-l border-line pl-2">
          {children.map((child) => (
            <ScopeTreeNode key={child.id} scope={child} scopes={scopes} onHoverLine={onHoverLine} />
          ))}
        </ul>
      )}
    </li>
  );
}
