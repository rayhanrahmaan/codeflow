/**
 * A short "why is this an error?" explanation for each semantic diagnostic
 * code. Shown next to each diagnostic in the UI's Semantic panel.
 */
import {
  SEM_INVALID_ASSIGNMENT,
  SEM_INVALID_LOGICAL_OPERAND,
  SEM_JUMP_OUTSIDE_LOOP,
  SEM_NON_BOOL_CONDITION,
  SEM_REDECLARATION,
  SEM_SCOPE_VIOLATION,
  SEM_TYPE_MISMATCH,
  SEM_UNDECLARED,
  SEMW_DIVISION_BY_ZERO,
  SEMW_NARROWING,
  SEMW_SHADOWING,
  SEMW_UNUSED_RESULT,
  SEMW_USED_BEFORE_ASSIGNMENT,
} from "./errorCodes";

export const SEMANTIC_EXPLANATIONS: Record<string, string> = {
  [SEM_UNDECLARED]:
    "Every variable must be declared (with int, float or bool) before it is used. No declaration was found in any open scope or in any closed one.",
  [SEM_REDECLARATION]:
    "A name may be declared only once in the same scope. An inner block may reuse it, but the same block may not.",
  [SEM_SCOPE_VIOLATION]:
    "A variable declared inside { } exists only until the closing }. This one was found, but in a block that has already ended.",
  [SEM_TYPE_MISMATCH]:
    "This operator does not accept these operand types: arithmetic needs numbers, % needs two ints, < > <= >= need numbers, and == != need two numbers or two bools.",
  [SEM_INVALID_ASSIGNMENT]:
    "The value does not fit the variable's type. Only int -> float widening is automatic; float -> int and any mix of bool and numbers are rejected.",
  [SEM_NON_BOOL_CONDITION]:
    "if and while conditions must be bool. Numbers are not converted to bool, so write a comparison such as x > 0 instead of x.",
  [SEM_INVALID_LOGICAL_OPERAND]: "The logical operators &&, || and ! work only on bool values.",
  [SEMW_SHADOWING]:
    "Allowed: inside this block the new variable hides the outer one with the same name, which is easy to confuse.",
  [SEMW_USED_BEFORE_ASSIGNMENT]:
    "No assignment to this variable appears earlier in the program, so its value may be undefined here.",
  [SEMW_DIVISION_BY_ZERO]: "Dividing by zero would fail when the program runs.",
  [SEM_JUMP_OUTSIDE_LOOP]:
    "'break' leaves the innermost loop and 'continue' starts its next iteration, so both must be inside a while, do-while or for loop.",
  [SEMW_NARROWING]:
    "Allowed in C and C++: the value is converted to the smaller type and its fractional part is cut off, e.g. 2.9 becomes 2.",
  [SEMW_UNUSED_RESULT]:
    "The value of this expression is computed and then thrown away. Did you mean an assignment such as x = x + 1 or x++?",
};

/** The explanation for a code, or an empty string if there is none. */
export function explainDiagnostic(code: string): string {
  return SEMANTIC_EXPLANATIONS[code] ?? "";
}
