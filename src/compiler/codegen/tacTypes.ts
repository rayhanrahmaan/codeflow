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
import type { BinaryOperator, UnaryOperator } from "../ast/astTypes";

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

export type TacInstruction =
  | TacAssign
  | TacBinaryOp
  | TacUnaryOp
  | TacLabel
  | TacGoto
  | TacIfFalseGoto
  | TacIfTrueGoto
  | TacPrint;
