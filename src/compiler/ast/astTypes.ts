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

/** What a function returns: a value type, or `void` (nothing). */
export type ReturnType = TypeName | "void";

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

/** The letter of a printf/scanf conversion: %d %i (int), %f %lf (floating), %c (char), %s (text). */
export type FormatSpecifier = "d" | "i" | "f" | "lf" | "c" | "s";

/**
 * One printf/scanf conversion (C), e.g. %d, %5d, %-8s, %.2f or %lf.
 * Grammar: "%" flags? width? ( "." precision )? specifier
 */
export interface FormatConversion {
  specifier: FormatSpecifier;
  /** "-" pads on the right instead of the left, "0" pads numbers with zeros. */
  flags: string;
  /** Minimum printed width, or null. */
  width: number | null;
  /** Digits after the decimal point (%f), or null for the default (6). */
  precision: number | null;
}

/** A conversion as written in C, e.g. "%d", "%-5d" or "%.2f". */
export function conversionText(conversion: FormatConversion): string {
  const width = conversion.width === null ? "" : String(conversion.width);
  const precision = conversion.precision === null ? "" : `.${conversion.precision}`;
  return `%${conversion.flags}${width}${precision}${conversion.specifier}`;
}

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
  /** Java: true for `final int x = 1;` (no later assignment allowed). Absent otherwise. */
  isFinal?: boolean;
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
  declarations: (VarDeclNode | ArrayDeclNode)[];
}

/**
 * declarator → IDENTIFIER "[" INT_LITERAL? "]" ( "=" "{" expression ( "," expression )* "}" )?
 * A one-dimensional array with a size known at compile time (C, C++, Java).
 * `int a[] = {1, 2};` takes its size from the initializer.
 */
export interface ArrayDeclNode extends NodeBase {
  kind: "ArrayDecl";
  elementType: TypeName;
  name: string;
  size: number;
  /** The initializer list, or null if there is none. */
  initializer: ExpressionNode[] | null;
}

/** param → type IDENTIFIER. One parameter of a function, passed by value. */
export interface ParamNode extends NodeBase {
  kind: "Param";
  paramType: TypeName;
  name: string;
}

/**
 * functionDef → ( type | "void" ) IDENTIFIER "(" params? ")" block
 * params      → "void" | param ( "," param )*
 * Only at the top level (C, C++) or directly inside class Main (Java).
 * Positioned at the return type (Java: at the first modifier); `endLine` is
 * the line of the closing '}' of the body.
 */
export interface FunctionDeclNode extends NodeBase {
  kind: "FunctionDecl";
  returnType: ReturnType;
  name: string;
  params: ParamNode[];
  body: BlockNode;
  endLine: number;
  /** Java: the modifiers as written, e.g. ["public", "static"]. Absent in C and C++. */
  modifiers?: string[];
  /** Java: the name of main's `String[] args` parameter, if it has one. Absent otherwise. */
  stringArgs?: string;
}

/** returnStatement → "return" expression? ";" */
export interface ReturnNode extends NodeBase {
  kind: "Return";
  value: ExpressionNode | null;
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
export type ForInit = VarDeclNode | ArrayDeclNode | DeclListNode | AssignNode | ExprStmtNode;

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

/** `#include <header>` (C, C++): one supported header, at the top level only. */
export interface IncludeNode extends NodeBase {
  kind: "Include";
  /** The header name without < >, e.g. "stdio.h". */
  header: string;
}

/** `using namespace std;` (C++): one supported namespace, at the top level only. */
export interface UsingNode extends NodeBase {
  kind: "Using";
  /** The namespace name, e.g. "std". */
  namespace: string;
}

/** `import java.util.Scanner;` or `import java.util.*;` (Java), before the class. */
export interface ImportNode extends NodeBase {
  kind: "Import";
  /** The imported name, e.g. "java.util.Scanner". */
  name: string;
}

/**
 * classDecl → "public"? "class" "Main" "{" method* "}"   (Java)
 * The one class of a Java program; its methods are static. `endLine` is the
 * line of the closing '}'.
 */
export interface ClassDeclNode extends NodeBase {
  kind: "ClassDecl";
  name: string;
  methods: FunctionDeclNode[];
  endLine: number;
}

/**
 * scannerDecl → "Scanner" IDENTIFIER "=" "new" "Scanner" "(" "System" "." "in" ")" ";"
 * Creates a Scanner that reads the program's input (Java). It has no value
 * of its own in the TAC; its methods read values (see ScannerReadNode).
 */
export interface ScannerDeclNode extends NodeBase {
  kind: "ScannerDecl";
  name: string;
}

/**
 * Text that is printed as it is: a piece of a printf format string (C).
 * `value` has its escapes replaced (`\n` is a real newline).
 */
export interface StringLiteralNode extends NodeBase {
  kind: "StringLiteral";
  value: string;
}

/** One printed value and its conversion (`%d` ...), or null for the default format. */
export interface OutputValueNode extends NodeBase {
  kind: "OutputValue";
  value: ExpressionNode;
  conversion: FormatConversion | null;
}

/** What an output statement prints, in order. */
export type OutputItem = StringLiteralNode | OutputValueNode;

/** Where and how a C++ `endl` was written: "endl" or "std::endl". */
export interface EndlUse {
  form: string;
  line: number;
  column: number;
}

/**
 * An output statement.
 *   C:    printf "(" STRING ( "," argument )* ")" ";"
 *   C++:  cout ( "<<" item )+ ";"        (endl is the text "\n")
 *   Java: System.out.println "(" argument? ")" ";"   (println adds the text "\n")
 * The parser splits the format string into text pieces and converted values,
 * e.g. printf("x=%d\n", x) gives [text "x=", value x (%d), text "\n"].
 */
export interface OutputNode extends NodeBase {
  kind: "Output";
  /** The source form, e.g. "printf", "cout" or "std::cout" (shown in the AST). */
  form: string;
  items: OutputItem[];
  /**
   * C++: each endl of the statement (the items hold it as the text "\n").
   * The semantic analyzer checks that an unqualified endl has namespace std.
   * Empty for printf.
   */
  endls: EndlUse[];
}

/** One variable or array element that an input statement reads into. */
export interface InputTargetNode extends NodeBase {
  kind: "InputTarget";
  target: AssignTarget;
  /** The scanf conversion that reads it (C), or null if its type decides. */
  conversion: FormatConversion | null;
}

/**
 * An input statement.
 *   C:    scanf "(" STRING ( "," "&" target )* ")" ";"
 *   C++:  cin ( ">>" target )+ ";"
 */
export interface InputNode extends NodeBase {
  kind: "Input";
  /** The source form, e.g. "scanf", "cin" or "std::cin" (shown in the AST). */
  form: string;
  targets: InputTargetNode[];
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
  | ContinueNode
  | ArrayDeclNode
  | FunctionDeclNode
  | ReturnNode
  | IncludeNode
  | UsingNode
  | OutputNode
  | InputNode
  | ImportNode
  | ClassDeclNode
  | ScannerDeclNode;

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

/** A character literal such as `'a'` or `'\n'`. `value` is the character code. */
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
  target: AssignTarget;
  value: ExpressionNode;
}

/** What can be assigned or incremented: a variable or an array element. */
export type AssignTarget = IdentifierNode | IndexNode;

/** `array[index]`: one array element. Positioned at the array name. */
export interface IndexNode extends NodeBase {
  kind: "Index";
  array: IdentifierNode;
  index: ExpressionNode;
}

/** `name(arg, ...)`: a function call. Positioned at the function name. */
export interface CallNode extends NodeBase {
  kind: "Call";
  callee: string;
  args: ExpressionNode[];
}

/**
 * `++x`, `--x` (prefix: the value is the NEW value) or `x++`, `x--`
 * (postfix: the value is the OLD value). Positioned at the operator.
 */
export interface UpdateExprNode extends NodeBase {
  kind: "UpdateExpr";
  operator: UpdateOperator;
  prefix: boolean;
  target: AssignTarget;
}

/** The Scanner methods of the subset, with the type each one reads. */
export const SCANNER_METHODS = {
  nextInt: "int",
  nextDouble: "double",
  nextFloat: "float",
  nextBoolean: "bool",
} as const satisfies Record<string, TypeName>;

/** One Scanner method of the subset, e.g. "nextInt". */
export type ScannerMethod = keyof typeof SCANNER_METHODS;

/**
 * `scanner.nextInt()` (Java): reads the next value of the method's type from
 * the input. Positioned at the scanner name.
 */
export interface ScannerReadNode extends NodeBase {
  kind: "ScannerRead";
  scanner: string;
  method: ScannerMethod;
}

/** `array.length` (Java): the number of elements of an array. Positioned at the array name. */
export interface ArrayLengthNode extends NodeBase {
  kind: "ArrayLength";
  array: IdentifierNode;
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
  | UpdateExprNode
  | IndexNode
  | CallNode
  | ScannerReadNode
  | ArrayLengthNode;

/** Any AST node. */
export type AstNode =
  | ProgramNode
  | StatementNode
  | ExpressionNode
  | ParamNode
  | StringLiteralNode
  | OutputValueNode
  | InputTargetNode;
