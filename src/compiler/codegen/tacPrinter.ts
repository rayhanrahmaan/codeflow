/**
 * Turns TAC instructions into plain text, one instruction per line:
 *
 *   t1 = b * 2      x = 10      t2 = -x      L1:
 *   goto L1         ifFalse t1 goto L2       print y
 *
 * Instruction numbers are added by the UI, not here, so this output matches
 * the manual's examples exactly.
 */
import type { TacInstruction } from "./tacTypes";

/** Formats a single instruction. */
export function formatTacInstruction(instruction: TacInstruction): string {
  switch (instruction.kind) {
    case "Assign":
      return `${instruction.target} = ${instruction.source}`;
    case "BinaryOp":
      return `${instruction.target} = ${instruction.left} ${instruction.operator} ${instruction.right}`;
    case "UnaryOp":
      return `${instruction.target} = ${instruction.operator}${instruction.operand}`;
    case "Label":
      return `${instruction.label}:`;
    case "Goto":
      return `goto ${instruction.label}`;
    case "IfFalseGoto":
      return `ifFalse ${instruction.condition} goto ${instruction.label}`;
    case "IfTrueGoto":
      return `ifTrue ${instruction.condition} goto ${instruction.label}`;
    case "Print":
      return `print ${instruction.value}`;
  }
}

/** Formats a whole program, one instruction per line. */
export function printTac(instructions: readonly TacInstruction[]): string {
  return instructions.map(formatTacInstruction).join("\n");
}
