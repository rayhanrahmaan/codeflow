/**
 * The semantic validation checklist shown in the UI: one row per semantic
 * rule, marked passed (no errors) or failed (with the number of errors).
 */
import type { Diagnostic } from "../diagnostics/diagnostic";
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
} from "../diagnostics/errorCodes";
import { DEFAULT_LANGUAGE, LANGUAGE_RULES, type Language } from "../language";

/** One checklist row. */
export interface SemanticCheck {
  /** Rule name, e.g. "Undeclared variables". */
  rule: string;
  /** The error code this rule reports. */
  code: string;
  /** What the rule checks, in one sentence. */
  description: string;
  passed: boolean;
  /** Number of errors reported for this rule. */
  count: number;
}

/** One rule definition (a checklist row without its result). */
interface RuleDefinition {
  code: string;
  rule: string;
  description: string;
}

/** The mini rules, in the order they are shown. */
const RULES: readonly RuleDefinition[] = [
  {
    code: SEM_UNDECLARED,
    rule: "Undeclared variables",
    description: "Every variable is declared before it is used.",
  },
  {
    code: SEM_REDECLARATION,
    rule: "Redeclarations",
    description: "No variable is declared twice in the same scope.",
  },
  {
    code: SEM_SCOPE_VIOLATION,
    rule: "Scope violations",
    description: "No variable is used after the block that declared it has ended.",
  },
  {
    code: SEM_TYPE_MISMATCH,
    rule: "Type mismatches in expressions",
    description: "Arithmetic, relational and equality operators get operands of allowed types.",
  },
  {
    code: SEM_INVALID_ASSIGNMENT,
    rule: "Assignment compatibility",
    description: "Every assigned value fits the variable's type (only int -> float widening).",
  },
  {
    code: SEM_NON_BOOL_CONDITION,
    rule: "Boolean conditions",
    description: "Every 'if' and 'while' condition has type bool.",
  },
  {
    code: SEM_INVALID_LOGICAL_OPERAND,
    rule: "Logical operands",
    description: "'&&', '||' and '!' are applied only to bool values.",
  },
];

/** Extra rules of the C, C++ and Java modes. */
const EXTENDED_RULES: readonly RuleDefinition[] = [
  {
    code: SEM_JUMP_OUTSIDE_LOOP,
    rule: "Loop control",
    description: "'break' and 'continue' appear only inside a loop.",
  },
  {
    code: SEM_UNDEFINED_FUNCTION,
    rule: "Defined functions",
    description: "Every called function is defined.",
  },
  {
    code: SEM_ARGUMENT_COUNT,
    rule: "Argument count",
    description: "Every call passes as many arguments as the function has parameters.",
  },
  {
    code: SEM_ARGUMENT_TYPE,
    rule: "Argument types",
    description: "Every argument fits its parameter's type.",
  },
  {
    code: SEM_INVALID_RETURN,
    rule: "Return statements",
    description: "Every return matches the function's return type.",
  },
  {
    code: SEM_MISSING_RETURN,
    rule: "Missing returns",
    description: "Every non-void function returns a value on every path.",
  },
  {
    code: SEM_INVALID_ARRAY_USE,
    rule: "Array use",
    description: "Arrays are indexed, sized and initialized correctly.",
  },
  {
    code: SEM_NON_INTEGER_INDEX,
    rule: "Integer indexes",
    description: "Every array index is an integer.",
  },
  {
    code: SEM_INDEX_OUT_OF_BOUNDS,
    rule: "Constant index bounds",
    description: "Every constant index is inside the array.",
  },
];

/** Extra rules of the C and C++ modes (headers, I/O values, main). */
const PROGRAM_RULES: readonly RuleDefinition[] = [
  {
    code: SEM_MISSING_INCLUDE,
    rule: "Required headers",
    description: "Every library feature has its #include (and, in C++, namespace std).",
  },
  {
    code: SEM_FORMAT_MISMATCH,
    rule: "Input/output types",
    description: "Every printed or read value has a type its statement accepts.",
  },
  {
    code: SEM_INVALID_MAIN,
    rule: "Entry point",
    description: "The program defines an int main function without parameters.",
  },
];

/** Extra rules of the Java mode (import, I/O values, main, final). */
const JAVA_PROGRAM_RULES: readonly RuleDefinition[] = [
  {
    code: SEM_MISSING_INCLUDE,
    rule: "Required imports",
    description: "Scanner is imported with import java.util.Scanner;.",
  },
  {
    code: SEM_FORMAT_MISMATCH,
    rule: "Input/output types",
    description: "Every printed value has a type (not void).",
  },
  {
    code: SEM_INVALID_MAIN,
    rule: "Entry point",
    description: "Class Main defines public static void main(String[] args).",
  },
  {
    code: SEM_FINAL_ASSIGNMENT,
    rule: "Final variables",
    description: "No final variable is assigned after its declaration.",
  },
];

/** The checklist rows for one mode. */
function rulesFor(language: Language): readonly RuleDefinition[] {
  const rules = LANGUAGE_RULES[language];
  if (!rules.extendedSyntax) return RULES;
  const programRules = rules.topLevel === "class" ? JAVA_PROGRAM_RULES : PROGRAM_RULES;
  return [...RULES, ...EXTENDED_RULES, ...programRules];
}

/** Builds the checklist from the semantic errors, with the rules of `language`. */
export function buildChecklist(
  semanticErrors: readonly Diagnostic[],
  language: Language = DEFAULT_LANGUAGE,
): SemanticCheck[] {
  return rulesFor(language).map(({ code, rule, description }) => {
    const count = semanticErrors.filter((error) => error.code === code).length;
    return { rule, code, description, passed: count === 0, count };
  });
}
