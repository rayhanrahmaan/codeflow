/**
 * Phase 6: Three-Address Code generator.
 *
 * Walks the AST (which has passed all earlier checks) and emits a flat list
 * of TAC instructions. The translation schemes are documented, with
 * examples, in docs/tac-spec.md.
 *
 *   newTemp()   gives t1, t2, ...   (holds an intermediate expression result)
 *   newLabel()  gives L1, L2, ...   (a jump target for if / while)
 *
 * Both counters start again from 1 for every compilation.
 *
 * Variable names: a variable keeps its source name, unless it shadows an
 * outer variable; then it is renamed with its scope id (`x` -> `x_1`).
 * See tacNames.ts.
 */
import type {
  ExpressionNode,
  IfNode,
  ProgramNode,
  StatementNode,
  WhileNode,
} from "../ast/astTypes";
import { collectDeclaredNames, TacNameScopes } from "./tacNames";
import type { TacInstruction } from "./tacTypes";

/** Translates a whole program to TAC. Only call this for programs without errors. */
export function generateTac(program: ProgramNode): TacInstruction[] {
  const generator = new TacGenerator(collectDeclaredNames(program.statements));
  for (const statement of program.statements) {
    generator.generateStatement(statement);
  }
  return generator.instructions;
}

class TacGenerator {
  readonly instructions: TacInstruction[] = [];
  private tempCount = 0;
  private labelCount = 0;
  /** Maps source variable names to TAC names, following the block scopes. */
  private readonly names: TacNameScopes;

  /** Every variable name declared in the source (temporaries and labels must avoid them). */
  private readonly sourceNames: ReadonlySet<string>;

  constructor(sourceNames: ReadonlySet<string>) {
    this.sourceNames = sourceNames;
    this.names = new TacNameScopes(sourceNames);
  }

  /**
   * A fresh temporary name: t1, t2, ... A number is skipped if the program
   * itself declares a variable with that name (e.g. `int t1;`), so a
   * temporary can never overwrite a user variable.
   */
  private newTemp(): string {
    do {
      this.tempCount++;
    } while (this.sourceNames.has(`t${this.tempCount}`));
    return `t${this.tempCount}`;
  }

  /** A fresh label name: L1, L2, ... (skipping names the program uses as variables). */
  private newLabel(): string {
    do {
      this.labelCount++;
    } while (this.sourceNames.has(`L${this.labelCount}`));
    return `L${this.labelCount}`;
  }

  private emit(instruction: TacInstruction): void {
    this.instructions.push(instruction);
  }

  // ---------------------------------------------------------------------------
  // Statements
  // ---------------------------------------------------------------------------

  /** Emits the code for one statement. One `case` per statement kind. */
  generateStatement(node: StatementNode): void {
    switch (node.kind) {
      case "VarDecl": {
        // `int x;` emits nothing (storage is implicit).
        // `int x = e;` is just the assignment `x = e`.
        // The initializer is generated BEFORE the name is declared, because it
        // still refers to any outer `x` (same order as the semantic analyzer).
        const value = node.initializer === null ? null : this.generateExpression(node.initializer);
        const target = this.names.declare(node.name);
        if (value !== null) {
          this.emit({ kind: "Assign", target, source: value, sourceLine: node.line });
        }
        return;
      }
      case "Assign": {
        const value = this.generateExpression(node.value);
        const target = this.names.nameOf(node.name);
        this.emit({ kind: "Assign", target, source: value, sourceLine: node.line });
        return;
      }
      case "Print": {
        const value = this.generateExpression(node.expression);
        this.emit({ kind: "Print", value, sourceLine: node.line });
        return;
      }
      case "Block":
        // A block is just its statements in order. TAC has no scopes; the
        // name table only tracks them to rename shadowed variables.
        this.names.enterBlock();
        for (const statement of node.statements) {
          this.generateStatement(statement);
        }
        this.names.exitBlock();
        return;
      case "If":
        return this.generateIf(node);
      case "While":
        return this.generateWhile(node);
    }
  }

  /**
   * if (c) S             code(c)
   *                      ifFalse tc goto Lend
   *                      code(S)
   *                      Lend:
   *
   * if (c) S1 else S2    code(c)
   *                      ifFalse tc goto Lelse
   *                      code(S1)
   *                      goto Lend
   *                      Lelse:
   *                      code(S2)
   *                      Lend:
   */
  private generateIf(node: IfNode): void {
    const line = node.line;
    if (node.elseBranch === null) {
      const endLabel = this.newLabel();
      const condition = this.generateExpression(node.condition);
      this.emit({ kind: "IfFalseGoto", condition, label: endLabel, sourceLine: line });
      this.generateStatement(node.thenBranch);
      this.emit({ kind: "Label", label: endLabel, sourceLine: line });
      return;
    }

    const elseLabel = this.newLabel();
    const endLabel = this.newLabel();
    const condition = this.generateExpression(node.condition);
    this.emit({ kind: "IfFalseGoto", condition, label: elseLabel, sourceLine: line });
    this.generateStatement(node.thenBranch);
    this.emit({ kind: "Goto", label: endLabel, sourceLine: line });
    this.emit({ kind: "Label", label: elseLabel, sourceLine: line });
    this.generateStatement(node.elseBranch);
    this.emit({ kind: "Label", label: endLabel, sourceLine: line });
  }

  /**
   * while (c) S          Lstart:
   *                      code(c)
   *                      ifFalse tc goto Lend
   *                      code(S)
   *                      goto Lstart
   *                      Lend:
   *
   * Two labels are needed: Lstart to jump BACK and re-test the condition
   * after each iteration, and Lend to jump OUT when the condition is false.
   */
  private generateWhile(node: WhileNode): void {
    const line = node.line;
    const startLabel = this.newLabel();
    const endLabel = this.newLabel();
    this.emit({ kind: "Label", label: startLabel, sourceLine: line });
    const condition = this.generateExpression(node.condition);
    this.emit({ kind: "IfFalseGoto", condition, label: endLabel, sourceLine: line });
    this.generateStatement(node.body);
    this.emit({ kind: "Goto", label: startLabel, sourceLine: line });
    this.emit({ kind: "Label", label: endLabel, sourceLine: line });
  }

  // ---------------------------------------------------------------------------
  // Expressions
  // ---------------------------------------------------------------------------

  /**
   * Emits code for an expression (post-order: operands first, then the
   * operator) and returns the operand that holds its value.
   *
   * Literals and variables need no code: they are used directly.
   * Every operator result goes into a new temporary.
   * `&&`, `||` and `!` are ordinary TAC operations (no short-circuit jumps).
   */
  private generateExpression(node: ExpressionNode): string {
    switch (node.kind) {
      case "IntLiteral":
      case "FloatLiteral":
        return node.raw;
      case "BoolLiteral":
        return node.value ? "true" : "false";
      case "Identifier":
        return this.names.nameOf(node.name);
      case "UnaryOp": {
        const operand = this.generateExpression(node.operand);
        const target = this.newTemp();
        this.emit({
          kind: "UnaryOp",
          target,
          operator: node.operator,
          operand,
          sourceLine: node.line,
        });
        return target;
      }
      case "BinaryOp": {
        const left = this.generateExpression(node.left);
        const right = this.generateExpression(node.right);
        const target = this.newTemp();
        this.emit({
          kind: "BinaryOp",
          target,
          left,
          operator: node.operator,
          right,
          sourceLine: node.line,
        });
        return target;
      }
    }
  }
}
