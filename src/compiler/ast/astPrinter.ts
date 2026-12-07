/**
 * Prints the AST as an indented text tree (used by the CLI and the UI's text view):
 *
 *   Program
 *   ├── VarDecl (int x) [line 1]
 *   ├── While [line 7]
 *   │   ├── Condition: BinaryOp (>)
 *   │   │   ├── Identifier x
 *   │   │   └── IntLiteral 0
 *   │   └── Body: Block
 *   ...
 */
import { nodeChildren, nodeLabel, showsLineTag } from "./astNodeInfo";
import type { AstNode } from "./astTypes";

/** Returns the whole tree as text, one node per line. */
export function printAst(root: AstNode): string {
  const lines: string[] = [nodeText(root, null)];
  appendChildren(root, "", lines);
  return lines.join("\n");
}

/** One line of the tree: optional "Role: ", the label, and an optional "[line N]" tag. */
function nodeText(node: AstNode, role: string | null): string {
  const rolePrefix = role === null ? "" : `${role}: `;
  const lineTag = showsLineTag(node) ? ` [line ${node.line}]` : "";
  return `${rolePrefix}${nodeLabel(node)}${lineTag}`;
}

/**
 * Adds the children of `node` to `lines`. `prefix` holds the vertical bars of
 * the ancestors. The last child gets "└── " and its subtree is indented with
 * spaces; the others get "├── " and their subtree continues the "│" bar.
 */
function appendChildren(node: AstNode, prefix: string, lines: string[]): void {
  const children = nodeChildren(node);
  for (let index = 0; index < children.length; index++) {
    const child = children[index];
    const isLast = index === children.length - 1;
    lines.push(prefix + (isLast ? "└── " : "├── ") + nodeText(child.node, child.role));
    appendChildren(child.node, prefix + (isLast ? "    " : "│   "), lines);
  }
}
