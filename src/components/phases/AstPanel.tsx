/**
 * Phase 3 panel: the AST as (a) an interactive collapsible tree, built with
 * plain React and CSS, or (b) the monospace text tree. "Copy DOT" and
 * "Download .dot" export it for Graphviz.
 */
import { useMemo, useState } from "react";
import {
  astToDot,
  astToTree,
  printAst,
  type AstTreeNode,
  type CompilationResult,
} from "../../compiler";
import type { SourceLinkProps } from "../uiTypes";
import { ExportButtons, LineBadge, StatusBanner, ToolButton } from "./PanelParts";
import { astKindColor } from "./panelUtils";

interface AstPanelProps extends SourceLinkProps {
  result: CompilationResult;
}

/** Ids of every node that has children (the nodes that can be collapsed). */
function collapsibleIds(node: AstTreeNode): string[] {
  if (node.children.length === 0) return [];
  return [node.id, ...node.children.flatMap(collapsibleIds)];
}

export default function AstPanel({ result, onHoverLine, onJumpTo }: AstPanelProps) {
  const [view, setView] = useState<"tree" | "text">("tree");
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());

  const ast = result.ast;
  const tree = useMemo(() => (ast === null ? null : astToTree(ast)), [ast]);
  const dot = useMemo(() => (ast === null ? "" : astToDot(ast)), [ast]);
  if (ast === null || tree === null) {
    return <StatusBanner tone="muted">No AST was produced.</StatusBanner>;
  }

  const toggle = (id: string) => {
    const next = new Set(collapsed);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setCollapsed(next);
  };

  return (
    <div>
      {result.syntaxErrors.length > 0 && (
        <StatusBanner tone="error">
          Partial AST: statements that could not be parsed are left out (
          {result.syntaxErrors.length} syntax error(s)).
        </StatusBanner>
      )}
      <div className="flex flex-wrap items-center gap-2 px-3 py-2">
        <ToolButton onClick={() => setView("tree")} active={view === "tree"}>
          Tree
        </ToolButton>
        <ToolButton onClick={() => setView("text")} active={view === "text"}>
          Text
        </ToolButton>
        {view === "tree" && (
          <>
            <ToolButton onClick={() => setCollapsed(new Set())}>Expand all</ToolButton>
            <ToolButton onClick={() => setCollapsed(new Set(collapsibleIds(tree).slice(1)))}>
              Collapse all
            </ToolButton>
          </>
        )}
        <span className="ml-auto flex gap-2">
          <ExportButtons text={dot} fileName="ast.dot" label="DOT" />
        </span>
      </div>

      {view === "text" ? (
        <pre className="px-3 pb-3 font-mono text-xs leading-snug text-ink">{printAst(ast)}</pre>
      ) : (
        <ul className="px-3 pb-3 font-mono text-xs">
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

/** One node and (unless collapsed) its children, recursively. */
function TreeNodeView({ node, collapsed, onToggle, onHoverLine, onJumpTo }: TreeNodeViewProps) {
  const hasChildren = node.children.length > 0;
  const isCollapsed = collapsed.has(node.id);
  return (
    <li>
      <div
        className="flex cursor-pointer items-center gap-1 rounded px-1 hover:bg-raised"
        onMouseEnter={() => onHoverLine(node.line)}
        onMouseLeave={() => onHoverLine(null)}
        onClick={() => onJumpTo(node.line, node.column)}
      >
        <button
          type="button"
          aria-label={isCollapsed ? "Expand" : "Collapse"}
          className={`w-4 text-ink-3 ${hasChildren ? "" : "invisible"}`}
          onClick={(event) => {
            event.stopPropagation();
            onToggle(node.id);
          }}
        >
          {isCollapsed ? "▸" : "▾"}
        </button>
        {node.role !== null && <span className="text-ink-3">{node.role}:</span>}
        <span className={astKindColor(node.kind)}>{node.label}</span>
        <LineBadge line={node.line} />
        {isCollapsed && <span className="text-ink-3">… {node.children.length} child(ren)</span>}
      </div>
      {hasChildren && !isCollapsed && (
        <ul className="ml-3 border-l border-line pl-2">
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
      )}
    </li>
  );
}
