/**
 * Phase 3: Abstract Syntax Tree (AST) node types.
 *
 * The AST keeps only the MEANING of the program. Punctuation the parser
 * needed (parentheses, semicolons, braces) is not stored: parentheses are
 * already encoded in the tree shape, and a Block node replaces its braces.
 *
 * Every node is a plain object with a `kind` field. Together the node types
 * form a "discriminated union", so later phases walk the tree with an
 * explicit `switch (node.kind)` and TypeScript checks every case.
 *
 * Every node records the `line` and `column` where it starts in the source.
 */

/** The three types of the language. */
export type TypeName = "int" | "float" | "bool";

/** Binary operators, written exactly as in the source. */
export type BinaryOperator =
  "+" | "-" | "*" | "/" | "%" | "<" | ">" | "<=" | ">=" | "==" | "!=" | "&&" | "||";

/** Unary (prefix) operators. */
export type UnaryOperator = "!" | "-";

/** Fields shared by every node. */
interface NodeBase {
  line: number;
  column: number;
}

// -----------------------------------------------------------------------------
// Statements
// -----------------------------------------------------------------------------

/** program → statement* EOF. Position is always 1:1. */
export interface ProgramNode extends NodeBase {
  kind: "Program";
  statements: StatementNode[];
}

/** block → "{" statement* "}". Positioned at "{"; `endLine` is the line of "}". */
export interface BlockNode extends NodeBase {
  kind: "Block";
  statements: StatementNode[];
  endLine: number;
}

/** declaration → type IDENTIFIER ( "=" expression )? ";". Positioned at the type keyword. */
export interface VarDeclNode extends NodeBase {
  kind: "VarDecl";
  varType: TypeName;
  name: string;
  initializer: ExpressionNode | null;
}

/** assignment → IDENTIFIER "=" expression ";". Positioned at the identifier. */
export interface AssignNode extends NodeBase {
  kind: "Assign";
  name: string;
  value: ExpressionNode;
}

/** ifStatement → "if" "(" expression ")" statement ( "else" statement )? */
export interface IfNode extends NodeBase {
  kind: "If";
  condition: ExpressionNode;
  thenBranch: StatementNode;
  elseBranch: StatementNode | null;
}

/** whileStatement → "while" "(" expression ")" statement */
export interface WhileNode extends NodeBase {
  kind: "While";
  condition: ExpressionNode;
  body: StatementNode;
}

/** printStatement → "print" expression ";" */
export interface PrintNode extends NodeBase {
  kind: "Print";
  expression: ExpressionNode;
}

export type StatementNode = BlockNode | VarDeclNode | AssignNode | IfNode | WhileNode | PrintNode;

// -----------------------------------------------------------------------------
// Expressions
// -----------------------------------------------------------------------------

/** `left operator right`. Positioned at the operator token. */
export interface BinaryOpNode extends NodeBase {
  kind: "BinaryOp";
  operator: BinaryOperator;
  left: ExpressionNode;
  right: ExpressionNode;
}

/** `operator operand` (prefix `!` or `-`). Positioned at the operator token. */
export interface UnaryOpNode extends NodeBase {
  kind: "UnaryOp";
  operator: UnaryOperator;
  operand: ExpressionNode;
}

/** An integer literal. `raw` keeps the source text (e.g. "007") for display. */
export interface IntLiteralNode extends NodeBase {
  kind: "IntLiteral";
  value: number;
  raw: string;
}

/** A float literal. `raw` keeps the source text (e.g. "10.0") so it prints unchanged. */
export interface FloatLiteralNode extends NodeBase {
  kind: "FloatLiteral";
  value: number;
  raw: string;
}

/** `true` or `false`. */
export interface BoolLiteralNode extends NodeBase {
  kind: "BoolLiteral";
  value: boolean;
}

/** A use of a variable name inside an expression. */
export interface IdentifierNode extends NodeBase {
  kind: "Identifier";
  name: string;
}

export type ExpressionNode =
  BinaryOpNode | UnaryOpNode | IntLiteralNode | FloatLiteralNode | BoolLiteralNode | IdentifierNode;

/** Any AST node. */
export type AstNode = ProgramNode | StatementNode | ExpressionNode;
