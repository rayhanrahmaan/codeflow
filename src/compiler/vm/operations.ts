/**
 * The arithmetic, comparison and logical operations of the VM.
 *
 * Rule for arithmetic: if either operand is a float, compute in floating
 * point; otherwise (int, char, bool) compute in 32-bit integers, where `/`
 * drops the fraction toward zero and `%` keeps the sign of the left operand,
 * as in C and Java. Integer division or modulo by zero is a runtime error;
 * floating-point division by zero gives Infinity, as in C and Java.
 */
import type { BinaryOperator, UnaryOperator } from "../ast/astTypes";
import { intValue, isTruthy, toNumber, wrapInt, type ScalarValue } from "./values";

/** A runtime error raised while executing one instruction. The VM adds the line. */
export class VmFault extends Error {}

/** `left operator right`. Throws VmFault for integer division or modulo by zero. */
export function binaryOperation(
  operator: BinaryOperator,
  left: ScalarValue,
  right: ScalarValue,
): ScalarValue {
  switch (operator) {
    case "+":
    case "-":
    case "*":
    case "/":
    case "%":
      return arithmetic(operator, left, right);
    case "<":
      return bool(toNumber(left) < toNumber(right));
    case ">":
      return bool(toNumber(left) > toNumber(right));
    case "<=":
      return bool(toNumber(left) <= toNumber(right));
    case ">=":
      return bool(toNumber(left) >= toNumber(right));
    case "==":
      return bool(toNumber(left) === toNumber(right));
    case "!=":
      return bool(toNumber(left) !== toNumber(right));
    case "&&":
      return bool(isTruthy(left) && isTruthy(right));
    case "||":
      return bool(isTruthy(left) || isTruthy(right));
  }
}

/** `-x` (a number of the same kind; char and bool become int) or `!x` (a bool). */
export function unaryOperation(operator: UnaryOperator, operand: ScalarValue): ScalarValue {
  if (operator === "!") {
    return bool(!isTruthy(operand));
  }
  if (operand.kind === "float") {
    return { kind: "float", value: -operand.value };
  }
  return intValue(-toNumber(operand));
}

function bool(value: boolean): ScalarValue {
  return { kind: "bool", value };
}

/** + - * / % with the float-or-integer rule above. */
function arithmetic(
  operator: "+" | "-" | "*" | "/" | "%",
  left: ScalarValue,
  right: ScalarValue,
): ScalarValue {
  const x = toNumber(left);
  const y = toNumber(right);
  if (left.kind === "float" || right.kind === "float") {
    return { kind: "float", value: floatArithmetic(operator, x, y) };
  }
  return { kind: "int", value: integerArithmetic(operator, x, y) };
}

function floatArithmetic(operator: "+" | "-" | "*" | "/" | "%", x: number, y: number): number {
  switch (operator) {
    case "+":
      return x + y;
    case "-":
      return x - y;
    case "*":
      return x * y;
    case "/":
      return x / y;
    case "%":
      return x % y;
  }
}

function integerArithmetic(operator: "+" | "-" | "*" | "/" | "%", x: number, y: number): number {
  switch (operator) {
    case "+":
      return wrapInt(x + y);
    case "-":
      return wrapInt(x - y);
    case "*":
      return Math.imul(x, y);
    case "/":
      if (y === 0) throw new VmFault("Division by zero");
      return wrapInt(Math.trunc(x / y));
    case "%":
      if (y === 0) throw new VmFault("Modulo by zero");
      return wrapInt(x % y);
  }
}
