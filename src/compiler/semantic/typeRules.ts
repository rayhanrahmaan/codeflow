/**
 * Type rules of the language (docs/type-rules.md), as small pure functions.
 *
 * The semantic analyzer asks these functions "what type does this operator
 * produce for these operand types?". Keeping the rules here, apart from the
 * tree walk, makes them easy to test and to compare with the rule table.
 */
import type { BinaryOperator, TypeName, UnaryOperator } from "../ast/astTypes";

/**
 * The type of an expression. "error" is an internal type given to an
 * expression that already has a reported error. Any rule that sees "error"
 * stays silent, so one mistake does not cause a cascade of further errors.
 */
export type ExpressionType = TypeName | "error";

/** int and float are the numeric types. */
export function isNumeric(type: ExpressionType): boolean {
  return type === "int" || type === "float";
}

/** True for `&&` and `||`, whose operand errors are reported as SEM007 instead of SEM004. */
export function isLogicalOperator(operator: BinaryOperator): boolean {
  return operator === "&&" || operator === "||";
}

/**
 * Result type of `left operator right`, or null if the operand types are not
 * allowed. Operands must be real types (not "error").
 *
 *   + - * /       int,int -> int ; any int/float mix -> float
 *   %             int,int -> int only
 *   < > <= >=     numeric, numeric -> bool
 *   == !=         both numeric, or both bool -> bool
 *   && ||         bool, bool -> bool
 */
export function binaryResultType(
  operator: BinaryOperator,
  left: TypeName,
  right: TypeName,
): TypeName | null {
  switch (operator) {
    case "+":
    case "-":
    case "*":
    case "/":
      if (!isNumeric(left) || !isNumeric(right)) return null;
      return left === "int" && right === "int" ? "int" : "float";
    case "%":
      return left === "int" && right === "int" ? "int" : null;
    case "<":
    case ">":
    case "<=":
    case ">=":
      return isNumeric(left) && isNumeric(right) ? "bool" : null;
    case "==":
    case "!=": {
      const bothNumeric = isNumeric(left) && isNumeric(right);
      const bothBool = left === "bool" && right === "bool";
      return bothNumeric || bothBool ? "bool" : null;
    }
    case "&&":
    case "||":
      return left === "bool" && right === "bool" ? "bool" : null;
  }
}

/**
 * Result type of a unary expression, or null if not allowed.
 *   !   bool -> bool
 *   -   int -> int, float -> float
 */
export function unaryResultType(operator: UnaryOperator, operand: TypeName): TypeName | null {
  if (operator === "!") {
    return operand === "bool" ? "bool" : null;
  }
  return isNumeric(operand) ? operand : null;
}

/**
 * The type to continue with after an operand error. Comparison and logical
 * operators ALWAYS produce bool, so we can keep checking the surrounding code
 * with "bool". For arithmetic and unary minus the result type is unknown, so
 * we use "error".
 */
export function typeAfterOperandError(operator: BinaryOperator | UnaryOperator): ExpressionType {
  switch (operator) {
    case "<":
    case ">":
    case "<=":
    case ">=":
    case "==":
    case "!=":
    case "&&":
    case "||":
    case "!":
      return "bool";
    default:
      return "error";
  }
}

/**
 * Assignment compatibility: can a value of type `value` be stored in a
 * variable of type `target`?
 *   same type       OK
 *   int -> float    OK (implicit widening, no information is lost)
 *   float -> int    ERROR (would lose the fractional part)
 *   bool <-> number ERROR
 * A value of type "error" is accepted silently (its error was already reported).
 */
export function isAssignable(target: TypeName, value: ExpressionType): boolean {
  if (value === "error" || value === target) {
    return true;
  }
  return target === "float" && value === "int";
}
