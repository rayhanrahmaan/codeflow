/**
 * Exports the AST in Graphviz DOT format (bonus feature, manual Section 14).
 *
 * Paste the output into any Graphviz viewer (e.g. `dot -Tpng ast.dot -o ast.png`
 * or an online viewer) to get a drawing of the tree. Each AST node becomes one
 * DOT node `nK`; each parent-child link becomes an edge labelled with the
 * child's role (Condition, Body, ...) when it has one.
 */
import { nodeChildren, nodeLabel } from "./astNodeInfo";
import type { AstNode } from "./astTypes";

/** Fill colors by node group, so statements, expressions and leaves stand out. */
function fillColor(node: AstNode): string {
  switch (node.kind) {
    case "Program":
    case "Block":
      return "#e2e8f0";
    case "VarDecl":
    case "Assign":
    case "If":
    case "While":
    case "Print":
    case "DeclList":
    case "ExprStmt":
    case "For":
    case "DoWhile":
    case "Break":
    case "Continue":
    case "ArrayDecl":
    case "FunctionDecl":
    case "Param":
    case "Return":
    case "Include":
    case "Using":
    case "Output":
    case "Input":
    case "OutputValue":
    case "InputTarget":
    case "Import":
    case "ClassDecl":
    case "ScannerDecl":
      return "#bfdbfe";
    case "BinaryOp":
    case "UnaryOp":
    case "AssignExpr":
    case "UpdateExpr":
    case "Call":
    case "Index":
    case "ScannerRead":
    case "ArrayLength":
      return "#fde68a";
    case "IntLiteral":
    case "FloatLiteral":
    case "BoolLiteral":
    case "CharLiteral":
    case "StringLiteral":
      return "#bbf7d0";
    case "Identifier":
      return "#fbcfe8";
  }
}

/** Escapes text for use inside a double-quoted DOT string. */
export function escapeDotString(text: string): string {
  let result = "";
  for (const ch of text) {
    if (ch === "\\" || ch === '"') {
      result += "\\" + ch;
    } else if (ch === "\n") {
      result += "\\n";
    } else {
      result += ch;
    }
  }
  return result;
}

/** Returns a complete DOT `digraph` for the tree rooted at `root`. */
export function astToDot(root: AstNode): string {
  const lines: string[] = [
    "digraph AST {",
    '  node [shape=box, style="rounded,filled", fontname="Helvetica"];',
    '  edge [fontname="Helvetica", fontsize=10];',
  ];
  let nextId = 0;

  /** Writes `node` and its subtree; returns the DOT id given to `node`. */
  function visit(node: AstNode): string {
    const id = `n${nextId++}`;
    const label = escapeDotString(`${nodeLabel(node)}\nline ${node.line}`);
    lines.push(`  ${id} [label="${label}", fillcolor="${fillColor(node)}"];`);
    for (const child of nodeChildren(node)) {
      const childId = visit(child.node);
      const edgeLabel = child.role === null ? "" : ` [label="${escapeDotString(child.role)}"]`;
      lines.push(`  ${id} -> ${childId}${edgeLabel};`);
    }
    return id;
  }

  visit(root);
  lines.push("}");
  return lines.join("\n");
}
