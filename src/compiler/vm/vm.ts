/**
 * The TAC virtual machine: runs the three-address code of an error-free
 * program and collects its output. It interprets one instruction at a time;
 * it never uses `eval` or `Function`.
 *
 * Machine state:
 *   pc       index of the next instruction
 *   frames   the call stack; each frame holds the variables of one function
 *            call ("" = the code outside any function), where to return, and
 *            which temporary receives the return value
 *   args     values pushed by `param`, waiting for the next `call`
 *
 * Program start: the code outside functions runs first (function bodies are
 * skipped over). When it ends, `main` is called if the program has one.
 * The program stops when main returns, or at the end of the code if there
 * is no main.
 *
 * Runtime errors stop the program: integer division or modulo by zero, an
 * array index out of bounds, missing or invalid input, too deep recursion,
 * and the step limit (default 1,000,000 instructions), which stops infinite
 * loops. A variable read before any assignment holds 0 (or false, or 0.0).
 */
import type { ReturnType } from "../ast/astTypes";
import type { TacInstruction, TacProgram, TacVariableTypes } from "../codegen/tacTypes";
import { formatConverted } from "./format";
import { InputReader } from "./input";
import { binaryOperation, unaryOperation, VmFault } from "./operations";
import {
  convertTo,
  formatValue,
  isTruthy,
  parseLiteral,
  zeroValue,
  type ArrayValue,
  type ScalarValue,
  type Slot,
} from "./values";

/** Instructions executed before the VM stops a program (an infinite loop guard). */
export const DEFAULT_MAX_STEPS = 1_000_000;

/** Nested calls allowed before the VM reports a stack overflow. */
export const DEFAULT_MAX_CALL_DEPTH = 10_000;

/** A runtime error and the source line of the instruction that caused it. */
export interface RuntimeError {
  message: string;
  line: number;
}

/** The outcome of one run. */
export interface RunResult {
  /** Everything the program printed. */
  stdout: string;
  /** At most one error: execution stops at the first runtime error. */
  errors: RuntimeError[];
  /** Number of instructions executed. */
  steps: number;
}

/** Options of a run. */
export interface RunOptions {
  /** The program's input (values separated by whitespace). Default: empty. */
  stdin?: string;
  /** Default DEFAULT_MAX_STEPS. */
  maxSteps?: number;
  /** Default DEFAULT_MAX_CALL_DEPTH. */
  maxCallDepth?: number;
}

/** One function call in progress. */
interface Frame {
  /** The function's name, or "" for the code outside functions. */
  functionName: string;
  variables: Map<string, Slot>;
  /** Instruction to continue at after this call returns. */
  returnPc: number;
  /** Temporary of the caller that receives the return value (null: value unused). */
  resultTarget: string | null;
}

/** Runs a TAC program. Never throws for programs that passed compilation. */
export function runTac(program: TacProgram, options: RunOptions = {}): RunResult {
  return new Machine(program, options).run();
}

/** "1,000,000": groups digits with commas (no locale-dependent formatting). */
export function formatCount(count: number): string {
  const digits = String(count);
  let result = "";
  for (let index = 0; index < digits.length; index++) {
    const fromEnd = digits.length - index;
    result += digits.charAt(index) + (fromEnd > 1 && fromEnd % 3 === 1 ? "," : "");
  }
  return result;
}

/** "[Line 7] Runtime Error: Division by zero" */
export function formatRuntimeError(error: RuntimeError): string {
  return `[Line ${error.line}] Runtime Error: ${error.message}`;
}

class Machine {
  private readonly code: readonly TacInstruction[];
  private readonly types: TacVariableTypes;
  private readonly input: InputReader;
  private readonly maxSteps: number;
  private readonly maxCallDepth: number;

  /** Label name -> index of its `L:` instruction. */
  private readonly labels = new Map<string, number>();
  /** Function name -> index of its `func` instruction. */
  private readonly functionStarts = new Map<string, number>();
  /** Index of a `func` instruction -> index of its `end func`. */
  private readonly functionEnds = new Map<number, number>();

  private pc = 0;
  private steps = 0;
  private stdout = "";
  private mainStarted = false;
  private readonly frames: Frame[];
  private readonly args: ScalarValue[] = [];

  constructor(program: TacProgram, options: RunOptions) {
    this.code = program.instructions;
    this.types = program.variableTypes;
    this.input = new InputReader(options.stdin ?? "");
    this.maxSteps = options.maxSteps ?? DEFAULT_MAX_STEPS;
    this.maxCallDepth = options.maxCallDepth ?? DEFAULT_MAX_CALL_DEPTH;
    this.frames = [newFrame("", this.code.length, null)];
    this.indexInstructions();
  }

  /** Builds the label and function tables once, before running. */
  private indexInstructions(): void {
    let openFunction = -1;
    this.code.forEach((instruction, index) => {
      if (instruction.kind === "Label") this.labels.set(instruction.label, index);
      if (instruction.kind === "FunctionBegin") {
        this.functionStarts.set(instruction.name, index);
        openFunction = index;
      }
      if (instruction.kind === "FunctionEnd") this.functionEnds.set(openFunction, index);
    });
  }

  /** The fetch-execute loop. */
  run(): RunResult {
    const errors: RuntimeError[] = [];
    try {
      while (this.pc < this.code.length || this.startMain()) {
        if (this.steps >= this.maxSteps) {
          throw new VmFault(
            `Execution limit reached: stopped after ${formatCount(this.maxSteps)} instructions (is there an infinite loop?)`,
          );
        }
        this.steps++;
        this.execute(this.code[this.pc]);
      }
    } catch (error) {
      if (!(error instanceof VmFault)) throw error; // a VM bug: do not hide it
      errors.push({ message: error.message, line: this.currentLine() });
    }
    return { stdout: this.stdout, errors, steps: this.steps };
  }

  /** At the end of the top-level code: call main once, if it exists. */
  private startMain(): boolean {
    if (this.mainStarted || this.frames.length !== 1 || !this.functionStarts.has("main")) {
      return false;
    }
    this.mainStarted = true;
    this.callFunction("main", [], null, this.code.length);
    return true;
  }

  private currentLine(): number {
    const instruction = this.code[Math.min(this.pc, this.code.length - 1)];
    return instruction === undefined ? 0 : instruction.sourceLine;
  }

  // ---------------------------------------------------------------------------
  // Instructions
  // ---------------------------------------------------------------------------

  /** Executes one instruction and moves `pc`. One `case` per instruction kind. */
  private execute(instruction: TacInstruction): void {
    switch (instruction.kind) {
      case "Assign":
        this.store(instruction.target, this.read(instruction.source));
        break;
      case "BinaryOp": {
        const { operator, left, right } = instruction;
        this.store(
          instruction.target,
          binaryOperation(operator, this.read(left), this.read(right)),
        );
        break;
      }
      case "UnaryOp":
        this.store(
          instruction.target,
          unaryOperation(instruction.operator, this.read(instruction.operand)),
        );
        break;
      case "Label":
      case "Param":
      case "ArrayDecl":
      case "ArrayLoad":
      case "ArrayStore":
      case "Read":
      case "Print":
      case "Output":
        this.executeData(instruction);
        break;
      case "Goto":
        this.pc = this.labelIndex(instruction.label);
        return;
      case "IfFalseGoto":
      case "IfTrueGoto": {
        const jumpIfTrue = instruction.kind === "IfTrueGoto";
        if (isTruthy(this.read(instruction.condition)) === jumpIfTrue) {
          this.pc = this.labelIndex(instruction.label);
          return;
        }
        break;
      }
      case "FunctionBegin":
        // Reached by falling through, not by a call: skip the whole body.
        this.pc = (this.functionEnds.get(this.pc) ?? this.pc) + 1;
        return;
      case "FunctionEnd":
        this.returnFromFunction(null);
        return;
      case "Call": {
        const args = this.args.splice(this.args.length - instruction.argCount);
        this.callFunction(instruction.callee, args, instruction.target, this.pc + 1);
        return;
      }
      case "Return":
        this.returnFromFunction(instruction.value === null ? null : this.read(instruction.value));
        return;
    }
    this.pc++;
  }

  /** Instructions that only read or write data (pc then simply moves on). */
  private executeData(
    instruction: Extract<
      TacInstruction,
      {
        kind:
          | "Label"
          | "Param"
          | "ArrayDecl"
          | "ArrayLoad"
          | "ArrayStore"
          | "Read"
          | "Print"
          | "Output";
      }
    >,
  ): void {
    switch (instruction.kind) {
      case "Label":
        return;
      case "Output":
        for (const part of instruction.parts) {
          this.stdout +=
            part.kind === "text"
              ? part.text
              : formatConverted(this.read(part.operand), part.conversion, instruction.style);
        }
        return;
      case "Param":
        this.args.push(this.read(instruction.value));
        return;
      case "Print":
        this.stdout += formatValue(this.read(instruction.value)) + "\n";
        return;
      case "Read":
        this.store(
          instruction.target,
          this.input.read(instruction.valueType, instruction.source ?? instruction.target),
        );
        return;
      case "ArrayDecl": {
        const elements = Array.from({ length: instruction.size }, () =>
          zeroValue(instruction.elementType),
        );
        const array: ArrayValue = { kind: "array", elementType: instruction.elementType, elements };
        this.frame().variables.set(instruction.array, array);
        return;
      }
      case "ArrayLoad": {
        const array = this.array(instruction.array);
        const index = this.checkedIndex(array, instruction.array, instruction.index);
        this.store(instruction.target, array.elements[index]);
        return;
      }
      case "ArrayStore": {
        const array = this.array(instruction.array);
        const index = this.checkedIndex(array, instruction.array, instruction.index);
        array.elements[index] = convertTo(this.read(instruction.value), array.elementType);
        return;
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Calls
  // ---------------------------------------------------------------------------

  /** Enters `name` with `args` bound to its parameters (converted to their types). */
  private callFunction(
    name: string,
    args: readonly ScalarValue[],
    resultTarget: string | null,
    returnPc: number,
  ): void {
    if (this.frames.length > this.maxCallDepth) {
      throw new VmFault(
        `Call stack overflow: more than ${formatCount(this.maxCallDepth)} nested calls (is there infinite recursion?)`,
      );
    }
    const start = this.functionStarts.get(name) ?? -1;
    const begin = this.code[start];
    if (begin?.kind !== "FunctionBegin") {
      throw new VmFault(`Function '${name}' does not exist`);
    }
    const frame = newFrame(name, returnPc, resultTarget);
    const types = this.types[name] ?? {};
    begin.params.forEach((param, index) => {
      const value = args[index] ?? zeroValue(types[param] ?? "int");
      frame.variables.set(param, convertTo(value, types[param] ?? "int"));
    });
    this.frames.push(frame);
    this.pc = start + 1;
  }

  /**
   * Leaves the current function. The value is converted to the return type;
   * a non-void function that ends without `return` (only main in C/C++)
   * returns 0.
   */
  private returnFromFunction(value: ScalarValue | null): void {
    const frame = this.frames.pop();
    if (frame === undefined || this.frames.length === 0) {
      throw new VmFault("'return' outside a function");
    }
    const returnType = this.returnTypeOf(frame.functionName);
    if (frame.resultTarget !== null && returnType !== "void") {
      const result = value === null ? zeroValue(returnType) : convertTo(value, returnType);
      this.store(frame.resultTarget, result);
    }
    this.pc = frame.returnPc;
  }

  private returnTypeOf(name: string): ReturnType {
    const start = this.functionStarts.get(name);
    const begin = start === undefined ? undefined : this.code[start];
    return begin?.kind === "FunctionBegin" ? begin.returnType : "void";
  }

  // ---------------------------------------------------------------------------
  // Variables and operands
  // ---------------------------------------------------------------------------

  private frame(): Frame {
    return this.frames[this.frames.length - 1];
  }

  /** The value of an operand: a literal, or a variable/temporary of the current frame. */
  private read(operand: string): ScalarValue {
    const literal = parseLiteral(operand);
    if (literal !== null) return literal;
    const slot = this.frame().variables.get(operand);
    if (slot === undefined) {
      const type = this.types[this.frame().functionName]?.[operand];
      if (type === undefined) throw new VmFault(`'${operand}' has no value`);
      return zeroValue(type);
    }
    if (slot.kind === "array") throw new VmFault(`Array '${operand}' used as a value`);
    return slot;
  }

  /** Stores into a variable (converted to its declared type) or a temporary (as is). */
  private store(name: string, value: ScalarValue): void {
    const type = this.types[this.frame().functionName]?.[name];
    this.frame().variables.set(name, type === undefined ? value : convertTo(value, type));
  }

  private array(name: string): ArrayValue {
    const slot = this.frame().variables.get(name);
    if (slot === undefined || slot.kind !== "array") {
      throw new VmFault(`'${name}' is not an array`);
    }
    return slot;
  }

  /** The index as a number; a runtime error if it is outside 0 .. size-1. */
  private checkedIndex(array: ArrayValue, name: string, operand: string): number {
    const value = this.read(operand);
    const index = value.kind === "bool" ? Number(value.value) : Math.trunc(value.value);
    if (index < 0 || index >= array.elements.length) {
      throw new VmFault(
        `Array index ${index} is out of bounds for array '${name}' of size ${array.elements.length}`,
      );
    }
    return index;
  }

  private labelIndex(label: string): number {
    const index = this.labels.get(label);
    if (index === undefined) throw new VmFault(`Label '${label}' does not exist`);
    return index;
  }
}

function newFrame(functionName: string, returnPc: number, resultTarget: string | null): Frame {
  return { functionName, variables: new Map(), returnPc, resultTarget };
}
