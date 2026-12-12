/**
 * Control-flow facts used by the "missing return" check (SEM013).
 *
 * Rule: a function that returns a value must not be able to reach the end of
 * its body. `canCompleteNormally(S)` is true if execution can run off the
 * end of statement S (instead of leaving it by `return`, or looping forever).
 * The analysis is conservative and purely syntactic, like Java's
 * "reachability" rules:
 *
 *   return e;             cannot complete
 *   { S1 ... Sn }         completes unless one of the Si cannot complete
 *   if (c) S1 else S2     completes unless BOTH branches cannot complete
 *   if (c) S              completes (the condition may be false)
 *   while (true) S        completes only if S contains a `break` for this loop
 *   for (;;) S            same as while (true)
 *   do S while (c)        completes unless S cannot complete, or c is
 *                         constant true and there is no `break`
 *   anything else         completes
 *
 * A condition is "constant true" if it is the literal `true`, or (C, C++) a
 * non-zero integer literal such as `while (1)`.
 */
import type { ExpressionNode, StatementNode } from "../ast/astTypes";

/** True if execution can reach the end of `node` (see the table above). */
export function canCompleteNormally(node: StatementNode): boolean {
  switch (node.kind) {
    case "Return":
      return false;
    case "Block":
      return node.statements.every(canCompleteNormally);
    case "If":
      return (
        node.elseBranch === null ||
        canCompleteNormally(node.thenBranch) ||
        canCompleteNormally(node.elseBranch)
      );
    case "While":
      return !isConstantTrue(node.condition) || containsBreak(node.body);
    case "For":
      return (
        (node.condition !== null && !isConstantTrue(node.condition)) || containsBreak(node.body)
      );
    case "DoWhile":
      if (containsBreak(node.body)) return true;
      return canCompleteNormally(node.body) && !isConstantTrue(node.condition);
    default:
      return true;
  }
}

/** `true`, or a non-zero integer literal (C, C++ conditions). */
export function isConstantTrue(condition: ExpressionNode): boolean {
  if (condition.kind === "BoolLiteral") return condition.value;
  return condition.kind === "IntLiteral" && condition.value !== 0;
}

/**
 * True if `node` contains a `break` that leaves the loop whose body it is:
 * breaks inside NESTED loops belong to those loops and do not count.
 */
export function containsBreak(node: StatementNode): boolean {
  switch (node.kind) {
    case "Break":
      return true;
    case "Block":
      return node.statements.some(containsBreak);
    case "If":
      return (
        containsBreak(node.thenBranch) ||
        (node.elseBranch !== null && containsBreak(node.elseBranch))
      );
    default:
      return false; // nested loops and other statements
  }
}
