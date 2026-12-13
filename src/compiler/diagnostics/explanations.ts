/**
 * A short "why is this an error?" explanation for each semantic diagnostic
 * code. Shown next to each diagnostic in the UI's Semantic panel.
 */
import {
  SEM_INVALID_ASSIGNMENT,
  SEM_INVALID_LOGICAL_OPERAND,
  SEM_JUMP_OUTSIDE_LOOP,
  SEM_UNDEFINED_FUNCTION,
  SEM_ARGUMENT_COUNT,
  SEM_ARGUMENT_TYPE,
  SEM_INVALID_RETURN,
  SEM_MISSING_RETURN,
  SEM_INVALID_ARRAY_USE,
  SEM_NON_INTEGER_INDEX,
  SEM_INDEX_OUT_OF_BOUNDS,
  SEM_MISSING_INCLUDE,
  SEM_FORMAT_MISMATCH,
  SEM_INVALID_MAIN,
  SEM_FINAL_ASSIGNMENT,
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
  [SEM_UNDEFINED_FUNCTION]:
    "A function must be defined in the program before it can be called (above or below the call). Check the spelling of the name.",
  [SEM_ARGUMENT_COUNT]: "A call must pass exactly one argument for each parameter of the function.",
  [SEM_ARGUMENT_TYPE]:
    "Each argument is assigned to its parameter, so it must follow the same rules as an assignment (e.g. int -> double is fine).",
  [SEM_INVALID_RETURN]:
    "A function returns a value of its declared return type; a void function returns nothing; return can only appear inside a function.",
  [SEM_MISSING_RETURN]:
    "Every path through a non-void function must end in a return statement, otherwise the caller would get no value.",
  [SEM_INVALID_ARRAY_USE]:
    "An array is used one element at a time, a[i]. It needs a positive size, at most that many initial values, and cannot be assigned, returned or passed as a whole.",
  [SEM_NON_INTEGER_INDEX]:
    "Array elements are numbered 0, 1, 2, ..., so the index must be a whole number (int or char).",
  [SEM_INDEX_OUT_OF_BOUNDS]:
    "An array of size n has elements 0 to n-1. This constant index is outside that range.",
  [SEM_JUMP_OUTSIDE_LOOP]:
    "'break' leaves the innermost loop and 'continue' starts its next iteration, so both must be inside a while, do-while or for loop.",
  [SEMW_NARROWING]:
    "Allowed in C and C++: the value is converted to the smaller type and its fractional part is cut off, e.g. 2.9 becomes 2.",
  [SEM_MISSING_INCLUDE]:
    "In C, printf and scanf are declared in <stdio.h> and bool, true and false in <stdbool.h>. In C++, cout and cin are declared in <iostream> inside namespace std, so they also need 'using namespace std;' or the prefix std::. In Java, Scanner lives in package java.util and needs 'import java.util.Scanner;'.",
  [SEM_FORMAT_MISMATCH]:
    "Each % conversion reads or prints one value of a fixed type: %d an int, %f a float (or double in printf), %lf a double, %c a char. A void function call has no value to print.",
  [SEM_INVALID_MAIN]:
    "A program starts by calling main. In C and C++ it must exist, return int and take no parameters in this compiler. In Java it must be written exactly as public static void main(String[] args) inside class Main.",
  [SEM_FINAL_ASSIGNMENT]:
    "A final variable gets its value once, in its declaration. Any later assignment, compound assignment, ++ or -- to it is an error.",
  [SEMW_UNUSED_RESULT]:
    "The value of this expression is computed and then thrown away. Did you mean an assignment such as x = x + 1 or x++?",
};

/** The explanation for a code, or an empty string if there is none. */
export function explainDiagnostic(code: string): string {
  return SEMANTIC_EXPLANATIONS[code] ?? "";
}
