/**
 * Turns TAC instructions into plain text, one instruction per line:
 *
 *   t1 = b * 2      x = 10      t2 = -x      L1:
 *   goto L1         ifFalse t1 goto L2       print y
 *
 * Instruction numbers are added by the UI, not here, so this output matches
 * the manual's examples exactly.
 */
import { conversionText } from "../ast/astTypes";
import type { TacInstruction, TacOutputPart } from "./tacTypes";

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
    case "FunctionBegin":
      return instruction.params.length === 0
        ? `func ${instruction.name}:`
        : `func ${instruction.name}(${instruction.params.join(", ")}):`;
    case "FunctionEnd":
      return "end func";
    case "Param":
      return `param ${instruction.value}`;
    case "Call": {
      const call = `call ${instruction.callee}, ${instruction.argCount}`;
      return instruction.target === null ? call : `${instruction.target} = ${call}`;
    }
    case "Return":
      return instruction.value === null ? "return" : `return ${instruction.value}`;
    case "ArrayDecl":
      return `array ${instruction.array}[${instruction.size}]`;
    case "ArrayLoad":
      return `${instruction.target} = ${instruction.array}[${instruction.index}]`;
    case "ArrayStore":
      return `${instruction.array}[${instruction.index}] = ${instruction.value}`;
    case "Read":
      return `read ${instruction.target}`;
    case "Output":
      return formatOutput(instruction.parts);
  }
}

/** `print "x=%d\n", t1`: the parts as one C format string plus the operands. */
function formatOutput(parts: readonly TacOutputPart[]): string {
  let format = "";
  const operands: string[] = [];
  for (const part of parts) {
    if (part.kind === "text") {
      format += escapeFormatText(part.text);
    } else {
      format += part.conversion === null ? "%v" : conversionText(part.conversion);
      operands.push(part.operand);
    }
  }
  return [`print "${format}"`, ...operands].join(", ");
}

/** Writes text as it would appear inside a C format string literal. */
function escapeFormatText(text: string): string {
  let result = "";
  for (const ch of text) {
    result += FORMAT_ESCAPES.get(ch) ?? ch;
  }
  return result;
}

/** Characters that need an escape inside a format string literal. */
const FORMAT_ESCAPES: ReadonlyMap<string, string> = new Map([
  ["\\", "\\\\"],
  ['"', '\\"'],
  ["\n", "\\n"],
  ["\t", "\\t"],
  ["\r", "\\r"],
  ["\0", "\\0"],
  ["%", "%%"],
]);

/** Formats a whole program, one instruction per line. */
export function printTac(instructions: readonly TacInstruction[]): string {
  return instructions.map(formatTacInstruction).join("\n");
}
