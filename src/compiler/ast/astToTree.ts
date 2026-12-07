/**
 * Converts the AST into plain display objects for the UI's interactive tree.
 *
 * The React component only needs an id (for expand/collapse state), a label,
 * the node kind (for coloring), the source position (for highlighting the
 * editor line) and the children. Keeping this conversion here means the UI
 * contains no knowledge of the AST's shape.
 */
import { nodeChildren, nodeLabel } from "./astNodeInfo";
import type { AstNode } from "./astTypes";

/** One node of the UI tree. */
export interface AstTreeNode {
  /** Unique, stable id: "n0" for the root, then numbered in pre-order. */
  id: string;
  /** The AST node kind, e.g. "While" (used to pick a color). */
  kind: AstNode["kind"];
  /** Role in the parent ("Condition", "Body", ...) or null. */
  role: string | null;
  /** Display label, e.g. "BinaryOp (+)". */
  label: string;
  line: number;
  column: number;
  children: AstTreeNode[];
}

/** Builds the UI tree for the AST rooted at `root`. */
export function astToTree(root: AstNode): AstTreeNode {
  let nextId = 0;

  function convert(node: AstNode, role: string | null): AstTreeNode {
    const id = `n${nextId++}`;
    return {
      id,
      kind: node.kind,
      role,
      label: nodeLabel(node),
      line: node.line,
      column: node.column,
      children: nodeChildren(node).map((child) => convert(child.node, child.role)),
    };
  }

  return convert(root, null);
}
