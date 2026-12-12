/**
 * Type rules of the language (docs/type-rules.md), as small pure functions.
 *
 * The semantic analyzer asks these functions "what type does this operator
 * produce for these operand types?". Keeping the rules here, apart from the
 * tree walk, makes them easy to test and to compare with the rule table.
 *
 * Every function takes the mode's LanguageRules (default: mini). With the
 * mini rules only int, float and bool occur, and every answer is exactly the
 * original mini rule. The C, C++ and Java modes (docs/language-support.md,
 * section 3.6) add char and double, and C/C++ treat bool and char as small
 * integers (`cStyleTypes`).
 */
import type { BinaryOperator, ReturnType, TypeName, UnaryOperator } from "../ast/astTypes";
import { LANGUAGE_RULES, type LanguageRules } from "../language";

/**
 * The type of an expression. "error" is an internal type given to an
 * expression that already has a reported error. Any rule that sees "error"
 * stays silent, so one mistake does not cause a cascade of further errors.
 */
export type ExpressionType = ValueType | "error";

/**
 * A real (already checked) expression type: a variable type, or "void" for
 * the result of calling a void function, which no operator accepts.
 */
export type ValueType = ReturnType;

/** The rules used when a caller does not pass any: mini. */
const MINI_RULES: LanguageRules = LANGUAGE_RULES.mini;

/**
 * Integer types: int and char (char is a small integer); in C and C++ also
 * bool (`true` is 1).
 */
export function isIntegral(type: ExpressionType, rules: LanguageRules = MINI_RULES): boolean {
  return type === "int" || type === "char" || (rules.cStyleTypes && type === "bool");
}

/** Numeric types: the integer types plus float and double. */
export function isNumeric(type: ExpressionType, rules: LanguageRules = MINI_RULES): boolean {
  return isIntegral(type, rules) || type === "float" || type === "double";
}

/** True for `&&` and `||`, whose operand errors are reported as SEM007 instead of SEM004. */
export function isLogicalOperator(operator: BinaryOperator): boolean {
  return operator === "&&" || operator === "||";
}

/**
 * Result of arithmetic on two numbers ("usual arithmetic conversions"):
 * double if either is double, else float if either is float, else int
 * (char and bool are promoted to int first).
 */
function arithmeticType(left: ValueType, right: ValueType): TypeName {
  if (left === "double" || right === "double") return "double";
  if (left === "float" || right === "float") return "float";
  return "int";
}

/**
 * Result type of `left operator right`, or null if the operand types are not
 * allowed. Operands must be real types (not "error").
 *
 *   + - * /       numbers -> int, float or double (arithmeticType)
 *   %             integers -> int   (Java: any numbers -> arithmeticType)
 *   < > <= >=     numbers -> bool
 *   == !=         two numbers, or two bools -> bool
 *   && ||         bool, bool -> bool   (C, C++: any numbers or bools -> bool)
 */
export function binaryResultType(
  operator: BinaryOperator,
  left: ValueType,
  right: ValueType,
  rules: LanguageRules = MINI_RULES,
): TypeName | null {
  const bothNumeric = isNumeric(left, rules) && isNumeric(right, rules);
  switch (operator) {
    case "+":
    case "-":
    case "*":
    case "/":
      return bothNumeric ? arithmeticType(left, right) : null;
    case "%":
      if (isIntegral(left, rules) && isIntegral(right, rules)) return "int";
      return rules.floatModulo && bothNumeric ? arithmeticType(left, right) : null;
    case "<":
    case ">":
    case "<=":
    case ">=":
      return bothNumeric ? "bool" : null;
    case "==":
    case "!=": {
      const bothBool = left === "bool" && right === "bool";
      return bothNumeric || bothBool ? "bool" : null;
    }
    case "&&":
    case "||":
      return isCondition(left, rules) && isCondition(right, rules) ? "bool" : null;
  }
}

/**
 * Result type of a unary expression, or null if not allowed.
 *   !   bool -> bool          (C, C++: any number -> bool)
 *   -   int -> int, float -> float, double -> double (char, bool -> int)
 */
export function unaryResultType(
  operator: UnaryOperator,
  operand: ValueType,
  rules: LanguageRules = MINI_RULES,
): TypeName | null {
  if (operator === "!") {
    return isCondition(operand, rules) ? "bool" : null;
  }
  if (operand === "float" || operand === "double") return operand;
  return isNumeric(operand, rules) ? "int" : null;
}

/**
 * `++x` / `x--`: the variable must be int, char, float or double (not bool).
 * The result has the variable's type.
 */
export function canIncrement(type: ValueType): boolean {
  return type === "int" || type === "char" || type === "float" || type === "double";
}

/**
 * Can a value of this type be an if/while/for condition, or an operand of
 * `&&`, `||`, `!`? Mini and Java: only bool. C and C++: any number or bool
 * (zero is false).
 */
export function isCondition(type: ExpressionType, rules: LanguageRules = MINI_RULES): boolean {
  return type === "bool" || (rules.cStyleTypes && isNumeric(type, rules));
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
 * Size order of the numeric types. A conversion to a LOWER rank is a
 * narrowing conversion (it may lose information).
 */
const NUMERIC_RANK: Record<TypeName, number> = { bool: 0, char: 1, int: 2, float: 3, double: 4 };

/**
 * Outcome of storing a value in a variable:
 *   "ok"         allowed silently
 *   "narrowing"  allowed, with a warning (C, C++: a floating value into an integer)
 *   "error"      not allowed
 */
export type Conversion = "ok" | "narrowing" | "error";

/**
 * Can a value of type `value` be stored in a variable of type `target`?
 *
 *   same type                          ok
 *   widening (char -> int -> float -> double)   ok
 *   narrowing, mini and Java           error
 *   narrowing, C and C++               ok, but "narrowing" (warning) if a
 *                                      float/double goes into an int/char
 *   bool <-> number, mini and Java     error
 *   bool <-> number, C and C++         ok (bool is an integer)
 * A value of type "error" is accepted silently (its error was already reported).
 */
export function conversion(
  target: TypeName,
  value: ExpressionType,
  rules: LanguageRules = MINI_RULES,
): Conversion {
  if (value === "error" || value === target) return "ok";
  if (value === "void" || !isNumeric(target, rules) || !isNumeric(value, rules)) return "error";
  if (NUMERIC_RANK[value] < NUMERIC_RANK[target]) return "ok";
  if (!rules.cStyleTypes) return "error";
  const losesFraction = (value === "float" || value === "double") && isIntegral(target, rules);
  return losesFraction ? "narrowing" : "ok";
}

/** True if the conversion is allowed (with or without a warning). */
export function isAssignable(
  target: TypeName,
  value: ExpressionType,
  rules: LanguageRules = MINI_RULES,
): boolean {
  return conversion(target, value, rules) !== "error";
}
