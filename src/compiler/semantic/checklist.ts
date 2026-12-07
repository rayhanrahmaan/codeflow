/**
 * The semantic validation checklist shown in the UI: one row per semantic
 * rule, marked passed (no errors) or failed (with the number of errors).
 */
import type { Diagnostic } from "../diagnostics/diagnostic";
import {
  SEM_INVALID_ASSIGNMENT,
  SEM_INVALID_LOGICAL_OPERAND,
  SEM_NON_BOOL_CONDITION,
  SEM_REDECLARATION,
  SEM_SCOPE_VIOLATION,
  SEM_TYPE_MISMATCH,
  SEM_UNDECLARED,
} from "../diagnostics/errorCodes";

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

/** The rules, in the order they are shown. */
const RULES: readonly { code: string; rule: string; description: string }[] = [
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

/** Builds the checklist from the semantic errors. */
export function buildChecklist(semanticErrors: readonly Diagnostic[]): SemanticCheck[] {
  return RULES.map(({ code, rule, description }) => {
    const count = semanticErrors.filter((error) => error.code === code).length;
    return { rule, code, description, passed: count === 0, count };
  });
}
