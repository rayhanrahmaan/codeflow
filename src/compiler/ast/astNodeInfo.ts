/**
 * Shared description of AST nodes for display: a one-line label and a list of
 * children with their role (e.g. "Condition", "Body").
 *
 * The text printer, the DOT exporter and the UI tree serializer all use these
 * two functions, so every view shows the tree in exactly the same way.
 */
import type { AstNode, ForNode } from "./astTypes";

/** A child of a node, with the role it plays (null when the role is obvious). */
export interface AstChild {
  role: string | null;
  node: AstNode;
}

/**
 * The display label of a node, without children, e.g.
 * "VarDecl (int x)", "BinaryOp (+)", "IntLiteral 42", "Identifier x".
 */
export function nodeLabel(node: AstNode): string {
  switch (node.kind) {
    case "Program":
      return "Program";
    case "Block":
      return "Block";
    case "VarDecl":
      return `VarDecl (${node.varType} ${node.name})`;
    case "Assign":
      return `Assign (${node.name})`;
    case "If":
      return "If";
    case "While":
      return "While";
    case "Print":
      return "Print";
    case "BinaryOp":
      return `BinaryOp (${node.operator})`;
    case "UnaryOp":
      return `UnaryOp (${node.operator})`;
    case "IntLiteral":
      return `IntLiteral ${node.raw}`;
    case "FloatLiteral":
      return `FloatLiteral ${node.raw}`;
    case "BoolLiteral":
      return `BoolLiteral ${node.value}`;
    case "Identifier":
      return `Identifier ${node.name}`;
    case "DeclList":
      return "DeclList";
    case "ExprStmt":
      return "ExprStmt";
    case "For":
      return "For";
    case "DoWhile":
      return "DoWhile";
    case "Break":
      return "Break";
    case "Continue":
      return "Continue";
    case "CharLiteral":
      return `CharLiteral ${node.raw}`;
    case "AssignExpr":
      return `AssignExpr (${node.target.name} ${node.operator})`;
    case "UpdateExpr":
      return node.prefix
        ? `UpdateExpr (${node.operator}${node.target.name})`
        : `UpdateExpr (${node.target.name}${node.operator})`;
  }
}

/** The children of a node, in source order, each with its role. */
export function nodeChildren(node: AstNode): AstChild[] {
  switch (node.kind) {
    case "Program":
    case "Block":
      return node.statements.map((statement) => ({ role: null, node: statement }));
    case "VarDecl":
      return node.initializer === null ? [] : [{ role: "Initializer", node: node.initializer }];
    case "Assign":
      return [{ role: "Value", node: node.value }];
    case "If": {
      const children: AstChild[] = [
        { role: "Condition", node: node.condition },
        { role: "Then", node: node.thenBranch },
      ];
      if (node.elseBranch !== null) {
        children.push({ role: "Else", node: node.elseBranch });
      }
      return children;
    }
    case "While":
      return [
        { role: "Condition", node: node.condition },
        { role: "Body", node: node.body },
      ];
    case "Print":
      return [{ role: "Value", node: node.expression }];
    case "BinaryOp":
      return [
        { role: null, node: node.left },
        { role: null, node: node.right },
      ];
    case "UnaryOp":
      return [{ role: null, node: node.operand }];
    case "DeclList":
      return node.declarations.map((declaration) => ({ role: null, node: declaration }));
    case "ExprStmt":
      return [{ role: null, node: node.expression }];
    case "For":
      return forChildren(node);
    case "DoWhile":
      return [
        { role: "Body", node: node.body },
        { role: "Condition", node: node.condition },
      ];
    case "AssignExpr":
      return [{ role: "Value", node: node.value }];
    case "IntLiteral":
    case "FloatLiteral":
    case "BoolLiteral":
    case "CharLiteral":
    case "Identifier":
    case "Break":
    case "Continue":
    case "UpdateExpr":
      return [];
  }
}

/** Children of a `for` node: only the parts that are present, then the body. */
function forChildren(node: ForNode): AstChild[] {
  const children: AstChild[] = [];
  if (node.init !== null) children.push({ role: "Init", node: node.init });
  if (node.condition !== null) children.push({ role: "Condition", node: node.condition });
  if (node.update !== null) children.push({ role: "Update", node: node.update });
  children.push({ role: "Body", node: node.body });
  return children;
}

/**
 * True for statements that show a "[line N]" tag in the text tree. Blocks and
 * expressions are left out to keep the tree readable (their parent's line is
 * shown already).
 */
export function showsLineTag(node: AstNode): boolean {
  switch (node.kind) {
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
      return true;
    default:
      return false;
  }
}

/** Counts every node in the tree (used by tests and the UI summary). */
export function countNodes(node: AstNode): number {
  let total = 1;
  for (const child of nodeChildren(node)) {
    total += countNodes(child.node);
  }
  return total;
}
