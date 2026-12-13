/**
 * Phase 6: Three-Address Code (TAC) instruction types.
 *
 * TAC is a simple intermediate representation: every instruction has at most
 * one operator and at most three "addresses" (names), e.g. `t1 = b * 2`.
 *
 * Operands are plain strings: a variable name (`x`), a compiler temporary
 * (`t1`), or a literal written as in the source (`10`, `3.14`, `true`).
 *
 * Every instruction records `sourceLine`, the line of the source statement or
 * expression it came from, so the UI can highlight that line.
 */
import type {
  BinaryOperator,
  FormatConversion,
  ReturnType,
  TypeName,
  UnaryOperator,
} from "../ast/astTypes";

/** `target = source` */
export interface TacAssign {
  kind: "Assign";
  target: string;
  source: string;
  sourceLine: number;
}

/** `target = left operator right` */
export interface TacBinaryOp {
  kind: "BinaryOp";
  target: string;
  left: string;
  operator: BinaryOperator;
  right: string;
  sourceLine: number;
}

/** `target = operator operand`, e.g. `t1 = -x` or `t2 = !flag` */
export interface TacUnaryOp {
  kind: "UnaryOp";
  target: string;
  operator: UnaryOperator;
  operand: string;
  sourceLine: number;
}

/** `L1:`: a jump target. */
export interface TacLabel {
  kind: "Label";
  label: string;
  sourceLine: number;
}

/** `goto L1`: unconditional jump. */
export interface TacGoto {
  kind: "Goto";
  label: string;
  sourceLine: number;
}

/** `ifFalse t1 goto L2`: jump if the condition is false, otherwise fall through. */
export interface TacIfFalseGoto {
  kind: "IfFalseGoto";
  condition: string;
  label: string;
  sourceLine: number;
}

/**
 * `ifTrue t1 goto L1`: jump if the condition is true (C, C++, Java only:
 * used by do-while loops and short-circuit `||`).
 */
export interface TacIfTrueGoto {
  kind: "IfTrueGoto";
  condition: string;
  label: string;
  sourceLine: number;
}

/** `print x` */
export interface TacPrint {
  kind: "Print";
  value: string;
  sourceLine: number;
}

// -----------------------------------------------------------------------------
// Functions and arrays (C, C++, Java)
// -----------------------------------------------------------------------------

/**
 * `func name:` or `func name(a, b):`: start of a function body. When the
 * function is called, argument i is stored in parameter `params[i]`.
 */
export interface TacFunctionBegin {
  kind: "FunctionBegin";
  name: string;
  params: string[];
  /** Not printed: the VM converts returned values to this type. */
  returnType: ReturnType;
  sourceLine: number;
}

/** `end func`: end of a function body; reaching it returns from a void function. */
export interface TacFunctionEnd {
  kind: "FunctionEnd";
  name: string;
  sourceLine: number;
}

/** `param x`: pass x as the next argument of the following `call`. */
export interface TacParam {
  kind: "Param";
  value: string;
  sourceLine: number;
}

/**
 * `t = call f, n` (or `call f, n` when the result is not used): call f with
 * the last n `param` values.
 */
export interface TacCall {
  kind: "Call";
  target: string | null;
  callee: string;
  argCount: number;
  sourceLine: number;
}

/** `return x`, or `return` in a void function. */
export interface TacReturn {
  kind: "Return";
  value: string | null;
  sourceLine: number;
}

/** `array a[5]`: create array a with `size` elements, all 0 (or false). */
export interface TacArrayDecl {
  kind: "ArrayDecl";
  array: string;
  size: number;
  elementType: TypeName;
  sourceLine: number;
}

/** `t = a[i]`: array load. */
export interface TacArrayLoad {
  kind: "ArrayLoad";
  target: string;
  array: string;
  index: string;
  sourceLine: number;
}

/** `a[i] = x`: array store. */
export interface TacArrayStore {
  kind: "ArrayStore";
  array: string;
  index: string;
  value: string;
  sourceLine: number;
}

/**
 * `read x`: read the next value of type `valueType` from the input into x
 * (C scanf, C++ cin, Java Scanner).
 */
export interface TacRead {
  kind: "Read";
  target: string;
  valueType: TypeName;
  sourceLine: number;
  /**
   * What the program reads into, as the source writes it, for runtime error
   * messages when `target` is a temporary: `a[...]` or `sc.nextInt()`.
   * Absent when the target is the variable itself. Not printed.
   */
  source?: string;
}

/** One part of a formatted `print`: fixed text, or an operand and its conversion. */
export type TacOutputPart =
  | { kind: "text"; text: string }
  | { kind: "value"; operand: string; conversion: FormatConversion | null };

/**
 * How a value WITHOUT a conversion (%v) is printed: as C++'s cout does
 * (`2.5`, `3`, `0.333333`, bool as 1/0), or (later) as Java does. Not printed.
 */
export type OutputStyle = "c" | "cpp" | "java";

/**
 * `print "x=%d\n", t1`: formatted output (C printf, C++ cout), printed as
 * one format string followed by the operands of its conversions. Unlike
 * mini's `print x`, it adds no newline of its own. A value without a
 * conversion is shown as %v (the default format of its type, see `style`).
 */
export interface TacOutput {
  kind: "Output";
  parts: TacOutputPart[];
  style: OutputStyle;
  sourceLine: number;
}

export type TacInstruction =
  | TacAssign
  | TacBinaryOp
  | TacUnaryOp
  | TacLabel
  | TacGoto
  | TacIfFalseGoto
  | TacIfTrueGoto
  | TacPrint
  | TacFunctionBegin
  | TacFunctionEnd
  | TacParam
  | TacCall
  | TacReturn
  | TacArrayDecl
  | TacArrayLoad
  | TacArrayStore
  | TacRead
  | TacOutput;

/**
 * Declared type of every TAC variable, per function: `types[""]` for code
 * outside any function, `types["main"]` for main, ... TAC itself is untyped;
 * the VM uses this table to convert values on assignment (`float f = 3;`
 * stores 3.0) and to choose integer or floating-point arithmetic.
 * Arrays are recorded with their element type.
 */
export type TacVariableTypes = Record<string, Record<string, TypeName>>;

/** Everything Phase 6 produces: the instructions plus the variable types. */
export interface TacProgram {
  instructions: TacInstruction[];
  variableTypes: TacVariableTypes;
}
