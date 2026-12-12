/**
 * Run-time values of the TAC virtual machine.
 *
 * TAC is untyped, so every value carries its own kind. The kinds follow the
 * source types: int, char (a small integer that prints as a character),
 * float (used for both float and double) and bool. An array variable holds
 * an ArrayValue.
 *
 * Integers are 32-bit and wrap around on overflow (as in Java, and as most C
 * compilers do in practice). Floating-point values are JavaScript numbers.
 */
import type { TypeName } from "../ast/astTypes";
import { charLiteralValue, isDigit } from "../lexer/characters";

/** One scalar value. */
export type ScalarValue =
  | { kind: "int"; value: number }
  | { kind: "char"; value: number }
  | { kind: "float"; value: number }
  | { kind: "bool"; value: boolean };

/** A one-dimensional array: its element type and its elements. */
export interface ArrayValue {
  kind: "array";
  elementType: TypeName;
  elements: ScalarValue[];
}

/** What a variable can hold. */
export type Slot = ScalarValue | ArrayValue;

/** Wraps a number to a 32-bit signed integer, like Java's int. */
export function wrapInt(value: number): number {
  return value | 0;
}

/** An int value (wrapped to 32 bits, fraction dropped toward zero). */
export function intValue(value: number): ScalarValue {
  return { kind: "int", value: wrapInt(Math.trunc(value)) };
}

/** The numeric value of a scalar: true is 1, false is 0. */
export function toNumber(value: ScalarValue): number {
  return value.kind === "bool" ? (value.value ? 1 : 0) : value.value;
}

/** Truth value for conditions: false, 0 and 0.0 are false; anything else is true. */
export function isTruthy(value: ScalarValue): boolean {
  return value.kind === "bool" ? value.value : value.value !== 0;
}

/**
 * Converts a value to a declared type, as an assignment does:
 *   int     drops the fraction (2.9 -> 2) and wraps to 32 bits
 *   char    like int, keeping the character code
 *   float / double   any number
 *   bool    non-zero is true
 */
export function convertTo(value: ScalarValue, type: TypeName): ScalarValue {
  switch (type) {
    case "int":
      return intValue(toNumber(value));
    case "char":
      return { kind: "char", value: Math.trunc(toNumber(value)) };
    case "float":
    case "double":
      return { kind: "float", value: toNumber(value) };
    case "bool":
      return { kind: "bool", value: isTruthy(value) };
  }
}

/** The value a variable of this type starts with: 0, 0.0, '\0' or false. */
export function zeroValue(type: TypeName): ScalarValue {
  return convertTo({ kind: "int", value: 0 }, type);
}

/**
 * Reads a TAC literal operand: `42`, `2.50`, `true`, `false`, `'a'`, `'\n'`.
 * Returns null if the operand is a name (a variable or temporary).
 */
export function parseLiteral(operand: string): ScalarValue | null {
  if (operand === "true" || operand === "false") {
    return { kind: "bool", value: operand === "true" };
  }
  if (operand.startsWith("'")) {
    return { kind: "char", value: charLiteralValue(operand) };
  }
  if (!isDigit(operand.charAt(0))) {
    return null;
  }
  return operand.includes(".")
    ? { kind: "float", value: Number(operand) }
    : intValue(Number(operand));
}

/**
 * Formats a floating-point value in the shortest form that still looks like
 * a decimal number: 2.5 -> "2.5", 3 -> "3.0" (as Java prints doubles).
 */
export function formatFloat(value: number): string {
  if (Number.isNaN(value)) return "NaN";
  if (!Number.isFinite(value)) return value > 0 ? "Infinity" : "-Infinity";
  return Number.isInteger(value) ? value.toFixed(1) : String(value);
}

/** Formats a value for `print` (mini): 5, 2.5, 3.0, true, or the character for a char. */
export function formatValue(value: ScalarValue): string {
  switch (value.kind) {
    case "int":
      return String(value.value);
    case "char":
      return String.fromCharCode(value.value);
    case "float":
      return formatFloat(value.value);
    case "bool":
      return value.value ? "true" : "false";
  }
}
