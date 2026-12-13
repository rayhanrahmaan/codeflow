/**
 * Shared description of AST nodes for display: a one-line label and a list of
 * children with their role (e.g. "Condition", "Body").
 *
 * The text printer, the DOT exporter and the UI tree serializer all use these
 * two functions, so every view shows the tree in exactly the same way.
 */
import { conversionText, type AssignTarget, type AstNode, type ForNode } from "./astTypes";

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
      return `VarDecl (${node.isFinal === true ? "final " : ""}${node.varType} ${node.name})`;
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
      return `AssignExpr (${targetLabel(node.target)} ${node.operator})`;
    case "UpdateExpr": {
      const target = targetLabel(node.target);
      return node.prefix
        ? `UpdateExpr (${node.operator}${target})`
        : `UpdateExpr (${target}${node.operator})`;
    }
    case "ArrayDecl":
      return `ArrayDecl (${node.elementType} ${node.name}[${node.size}])`;
    case "FunctionDecl": {
      const modifiers = (node.modifiers ?? []).map((modifier) => `${modifier} `).join("");
      const args = node.stringArgs === undefined ? "" : `(String[] ${node.stringArgs})`;
      return `FunctionDecl (${modifiers}${node.returnType} ${node.name}${args})`;
    }
    case "Param":
      return `Param (${node.paramType} ${node.name})`;
    case "Return":
      return "Return";
    case "Call":
      return `Call ${node.callee}`;
    case "Index":
      return `Index ${node.array.name}`;
    case "Include":
      return `Include <${node.header}>`;
    case "Using":
      return `Using namespace ${node.namespace}`;
    case "Output":
      return `Output (${node.form})`;
    case "Input":
      return `Input (${node.form})`;
    case "StringLiteral":
      return `StringLiteral ${JSON.stringify(node.value)}`;
    case "OutputValue":
      return node.conversion === null ? "Value" : `Value (${conversionText(node.conversion)})`;
    case "InputTarget":
      return node.conversion === null
        ? "InputTarget"
        : `InputTarget (${conversionText(node.conversion)})`;
    case "Import":
      return `Import ${node.name}`;
    case "ClassDecl":
      return `ClassDecl (${node.name})`;
    case "ScannerDecl":
      return `ScannerDecl (${node.name})`;
    case "ScannerRead":
      return `ScannerRead (${node.scanner}.${node.method}())`;
    case "ArrayLength":
      return `ArrayLength (${node.array.name}.length)`;
  }
}

/** `x` for a variable, `a[]` for an array element (its index is shown as a child). */
function targetLabel(target: AssignTarget): string {
  return target.kind === "Identifier" ? target.name : `${target.array.name}[]`;
}

/** The "Target" child of an assignment or update, only for array elements. */
function targetChildren(target: AssignTarget): AstChild[] {
  return target.kind === "Index" ? [{ role: "Target", node: target }] : [];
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
      return [...targetChildren(node.target), { role: "Value", node: node.value }];
    case "UpdateExpr":
      return targetChildren(node.target);
    case "ArrayDecl":
      return (node.initializer ?? []).map((value, index) => ({ role: `[${index}]`, node: value }));
    case "FunctionDecl":
      return [
        ...node.params.map((param) => ({ role: null, node: param })),
        { role: "Body", node: node.body },
      ];
    case "Return":
      return node.value === null ? [] : [{ role: "Value", node: node.value }];
    case "Call":
      return node.args.map((arg, index) => ({ role: `Arg ${index + 1}`, node: arg }));
    case "Index":
      return [{ role: "Index", node: node.index }];
    case "Output":
      return node.items.map((item) => ({ role: null, node: item }));
    case "Input":
      return node.targets.map((target) => ({ role: null, node: target }));
    case "OutputValue":
      return [{ role: null, node: node.value }];
    case "InputTarget":
      return [{ role: null, node: node.target }];
    case "ClassDecl":
      return node.methods.map((method) => ({ role: null, node: method }));
    case "Include":
    case "Using":
    case "StringLiteral":
    case "Import":
    case "ScannerDecl":
    case "ScannerRead":
    case "ArrayLength":
      return [];
    case "IntLiteral":
    case "FloatLiteral":
    case "BoolLiteral":
    case "CharLiteral":
    case "Identifier":
    case "Break":
    case "Continue":
    case "Param":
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
    case "ArrayDecl":
    case "FunctionDecl":
    case "Return":
    case "Include":
    case "Using":
    case "Output":
    case "Input":
    case "Import":
    case "ClassDecl":
    case "ScannerDecl":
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
