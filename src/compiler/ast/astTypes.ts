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

/**
 * The variable types. Mini uses only int, float and bool; the C, C++ and
 * Java modes add char and double (Java writes bool as `boolean`).
 */
export type TypeName = "int" | "float" | "bool" | "char" | "double";

/** Binary operators, written exactly as in the source. */
export type BinaryOperator =
  "+" | "-" | "*" | "/" | "%" | "<" | ">" | "<=" | ">=" | "==" | "!=" | "&&" | "||";

/** Unary (prefix) operators. */
export type UnaryOperator = "!" | "-";

/** Assignment operators (C, C++, Java). `x += e` means `x = x + e`. */
export type AssignOperator = "=" | "+=" | "-=" | "*=" | "/=" | "%=";

/** The arithmetic operator inside each compound assignment: `x += e` is `x = x + e`. */
export const COMPOUND_OPERATORS: Record<Exclude<AssignOperator, "=">, BinaryOperator> = {
  "+=": "+",
  "-=": "-",
  "*=": "*",
  "/=": "/",
  "%=": "%",
};

/** Increment and decrement (C, C++, Java), prefix or postfix. */
export type UpdateOperator = "++" | "--";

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

/**
 * declaration → type declarator ( "," declarator )* ";"   (C, C++, Java)
 * Used only when one declaration names SEVERAL variables (`int a = 1, b;`);
 * a single variable is a plain VarDecl. Positioned at the type keyword.
 */
export interface DeclListNode extends NodeBase {
  kind: "DeclList";
  declarations: VarDeclNode[];
}

/**
 * expressionStatement → expression ";"   (C, C++, Java), e.g. `i++;` or `x += 2;`.
 * A plain `x = e;` is stored as an Assign node instead, like in mini.
 */
export interface ExprStmtNode extends NodeBase {
  kind: "ExprStmt";
  expression: ExpressionNode;
}

/** The first part of a `for`: a declaration, an expression statement, or nothing. */
export type ForInit = VarDeclNode | DeclListNode | AssignNode | ExprStmtNode;

/**
 * forStatement → "for" "(" forInit? ";" expression? ";" expression? ")" statement
 * Variables declared in `init` belong to a scope that covers the whole loop
 * and ends at `endLine` (the last line of the body).
 */
export interface ForNode extends NodeBase {
  kind: "For";
  init: ForInit | null;
  /** null means "always true", as in `for (;;)`. */
  condition: ExpressionNode | null;
  update: ExpressionNode | null;
  body: StatementNode;
  endLine: number;
}

/** doWhileStatement → "do" statement "while" "(" expression ")" ";" */
export interface DoWhileNode extends NodeBase {
  kind: "DoWhile";
  body: StatementNode;
  condition: ExpressionNode;
}

/** breakStatement → "break" ";"   (leaves the innermost loop) */
export interface BreakNode extends NodeBase {
  kind: "Break";
}

/** continueStatement → "continue" ";"   (jumps to the next iteration of the innermost loop) */
export interface ContinueNode extends NodeBase {
  kind: "Continue";
}

export type StatementNode =
  | BlockNode
  | VarDeclNode
  | AssignNode
  | IfNode
  | WhileNode
  | PrintNode
  | DeclListNode
  | ExprStmtNode
  | ForNode
  | DoWhileNode
  | BreakNode
  | ContinueNode;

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

/** A character literal such as `'a'` or `'
'`. `value` is the character code. */
export interface CharLiteralNode extends NodeBase {
  kind: "CharLiteral";
  value: number;
  raw: string;
}

/**
 * `target op value`, an assignment used as an expression (C, C++, Java).
 * Its value is the new value of the target. Positioned at the operator.
 */
export interface AssignExprNode extends NodeBase {
  kind: "AssignExpr";
  operator: AssignOperator;
  target: IdentifierNode;
  value: ExpressionNode;
}

/**
 * `++x`, `--x` (prefix: the value is the NEW value) or `x++`, `x--`
 * (postfix: the value is the OLD value). Positioned at the operator.
 */
export interface UpdateExprNode extends NodeBase {
  kind: "UpdateExpr";
  operator: UpdateOperator;
  prefix: boolean;
  target: IdentifierNode;
}

export type ExpressionNode =
  | BinaryOpNode
  | UnaryOpNode
  | IntLiteralNode
  | FloatLiteralNode
  | BoolLiteralNode
  | IdentifierNode
  | CharLiteralNode
  | AssignExprNode
  | UpdateExprNode;

/** Any AST node. */
export type AstNode = ProgramNode | StatementNode | ExpressionNode;
