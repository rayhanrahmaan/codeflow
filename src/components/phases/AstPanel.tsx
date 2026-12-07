/**
 * Phase 3 panel: the AST as (a) an interactive collapsible tree of node
 * cards, built with plain React and CSS, or (b) the monospace text tree.
 * "Copy DOT" and "Download .dot" export it for Graphviz.
 */
import { useMemo, useState } from "react";
import { ChevronRight, ChevronsDownUp, ChevronsUpDown, Network } from "lucide-react";
import {
  astToDot,
  astToTree,
  printAst,
  type AstTreeNode,
  type CompilationResult,
} from "../../compiler";
import EmptyState from "../ui/EmptyState";
import type { SourceLinkProps } from "../uiTypes";
import { ExportButtons, LineBadge, PanelHeader, StatusBanner, ToolButton } from "./PanelParts";
import { astKindColor } from "./panelUtils";

interface AstPanelProps extends SourceLinkProps {
  result: CompilationResult;
}

type AstView = "tree" | "text";

/** Ids of every node that has children (the nodes that can be collapsed). */
function collapsibleIds(node: AstTreeNode): string[] {
  if (node.children.length === 0) return [];
  return [node.id, ...node.children.flatMap(collapsibleIds)];
}

/** The AST tab. */
export default function AstPanel({ result, onHoverLine, onJumpTo }: AstPanelProps) {
  const [view, setView] = useState<AstView>("tree");
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());

  const ast = result.ast;
  const tree = useMemo(() => (ast === null ? null : astToTree(ast)), [ast]);
  const dot = useMemo(() => (ast === null ? "" : astToDot(ast)), [ast]);
  if (ast === null || tree === null) {
    return (
      <div>
        <PanelHeader tab="ast" title="Abstract Syntax Tree" />
        <EmptyState
          icon={<Network size={26} aria-hidden />}
          title="No AST was produced."
          accent="var(--color-ast)"
        />
      </div>
    );
  }

  const toggle = (id: string) => {
    const next = new Set(collapsed);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setCollapsed(next);
  };

  return (
    <div>
      <PanelHeader
        tab="ast"
        title="Abstract Syntax Tree"
        actions={<ExportButtons text={dot} fileName="ast.dot" label="DOT" />}
      />
      {result.syntaxErrors.length > 0 ? (
        <StatusBanner tone="error">
          Partial AST: statements that could not be parsed are left out (
          {result.syntaxErrors.length} syntax error(s)).
        </StatusBanner>
      ) : (
        <StatusBanner tone="ok">Complete AST for the whole program.</StatusBanner>
      )}

      <div className="flex flex-wrap items-center gap-2 px-4 pb-3">
        <div
          role="radiogroup"
          aria-label="AST view"
          className="inline-flex rounded-lg border border-line bg-raised p-0.5"
        >
          {(["tree", "text"] as const).map((option) => (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={view === option}
              onClick={() => setView(option)}
              className={`h-7 rounded-md px-3 text-[13px] font-medium capitalize transition-all duration-150 focus-visible:outline-2 focus-visible:outline-sky-400 ${
                view === option ? "bg-panel text-ink shadow-sm" : "text-ink-3 hover:text-ink"
              }`}
            >
              {option}
            </button>
          ))}
        </div>
        {view === "tree" && (
          <>
            <ToolButton
              onClick={() => setCollapsed(new Set())}
              icon={<ChevronsUpDown size={14} aria-hidden />}
            >
              Expand all
            </ToolButton>
            <ToolButton
              onClick={() => setCollapsed(new Set(collapsibleIds(tree).slice(1)))}
              icon={<ChevronsDownUp size={14} aria-hidden />}
            >
              Collapse all
            </ToolButton>
          </>
        )}
      </div>

      {view === "text" ? (
        <pre className="mx-4 mb-4 overflow-auto rounded-xl border border-line bg-raised p-4 font-mono text-[13px] leading-relaxed text-ink">
          {printAst(ast)}
        </pre>
      ) : (
        <ul className="px-4 pb-4 text-[13px]">
          <TreeNodeView
            node={tree}
            collapsed={collapsed}
            onToggle={toggle}
            onHoverLine={onHoverLine}
            onJumpTo={onJumpTo}
          />
        </ul>
      )}
    </div>
  );
}

interface TreeNodeViewProps extends SourceLinkProps {
  node: AstTreeNode;
  collapsed: ReadonlySet<string>;
  onToggle: (id: string) => void;
}

/** One node card and its children. Collapsing animates the children's height. */
function TreeNodeView({ node, collapsed, onToggle, onHoverLine, onJumpTo }: TreeNodeViewProps) {
  const hasChildren = node.children.length > 0;
  const isCollapsed = collapsed.has(node.id);
  const color = astKindColor(node.kind);
  return (
    <li className="py-0.5">
      <div
        className="group flex cursor-pointer items-center gap-2 rounded-lg border border-line bg-raised/60 py-1 pr-2 pl-1 transition-colors duration-150 hover:border-line-strong hover:bg-raised"
        style={{ boxShadow: `inset 3px 0 0 ${color}` }}
        onMouseEnter={() => onHoverLine(node.line)}
        onMouseLeave={() => onHoverLine(null)}
        onClick={() => onJumpTo(node.line, node.column)}
      >
        <button
          type="button"
          aria-label={isCollapsed ? "Expand" : "Collapse"}
          aria-expanded={hasChildren ? !isCollapsed : undefined}
          className={`ml-1 flex h-5 w-5 items-center justify-center rounded text-ink-3 hover:bg-hover hover:text-ink ${
            hasChildren ? "" : "invisible"
          }`}
          onClick={(event) => {
            event.stopPropagation();
            onToggle(node.id);
          }}
        >
          <ChevronRight
            size={14}
            aria-hidden
            className={`transition-transform duration-200 ${isCollapsed ? "" : "rotate-90"}`}
          />
        </button>
        {node.role !== null && <span className="text-ink-3">{node.role}:</span>}
        <span className="font-mono font-medium" style={{ color }}>
          {node.label}
        </span>
        <span className="ml-auto flex items-center gap-2">
          {isCollapsed && <span className="text-xs text-ink-3">{node.children.length} hidden</span>}
          <LineBadge line={node.line} />
        </span>
      </div>
      {hasChildren && (
        <div
          className="grid transition-[grid-template-rows] duration-200 ease-out"
          style={{ gridTemplateRows: isCollapsed ? "0fr" : "1fr" }}
          inert={isCollapsed}
        >
          <ul className="ml-3.5 min-h-0 overflow-hidden border-l border-line pl-3">
            {node.children.map((child) => (
              <TreeNodeView
                key={child.id}
                node={child}
                collapsed={collapsed}
                onToggle={onToggle}
                onHoverLine={onHoverLine}
                onJumpTo={onJumpTo}
              />
            ))}
          </ul>
        </div>
      )}
    </li>
  );
}
