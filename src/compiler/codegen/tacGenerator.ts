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
 * C, C++ and Java (LanguageRules.extendedSyntax) add for, do-while,
 * break/continue, `++ --`, compound assignment, assignment expressions and
 * SHORT-CIRCUIT `&&`/`||` (the right side runs only when needed). Mini keeps
 * its original code: `&&`/`||` are plain TAC operations there.
 *
 * Variable names: a variable keeps its source name, unless it shadows an
 * outer variable; then it is renamed with its scope id (`x` -> `x_1`).
 * See tacNames.ts.
 */
import {
  COMPOUND_OPERATORS,
  type AssignExprNode,
  type BinaryOpNode,
  type DoWhileNode,
  type ExpressionNode,
  type ForNode,
  type IdentifierNode,
  type IfNode,
  type ProgramNode,
  type StatementNode,
  type UpdateExprNode,
  type WhileNode,
} from "../ast/astTypes";
import { DEFAULT_LANGUAGE, LANGUAGE_RULES, type Language } from "../language";
import { collectDeclaredNames, TacNameScopes } from "./tacNames";
import type { TacInstruction } from "./tacTypes";

/** Where `break` and `continue` jump to inside one loop. */
interface LoopLabels {
  breakLabel: string;
  continueLabel: string;
}

/**
 * Translates a whole program to TAC, for `language` (default "mini").
 * Only call this for programs without errors.
 */
export function generateTac(
  program: ProgramNode,
  language: Language = DEFAULT_LANGUAGE,
): TacInstruction[] {
  const shortCircuit = LANGUAGE_RULES[language].extendedSyntax;
  const generator = new TacGenerator(collectDeclaredNames(program.statements), shortCircuit);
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
  /** True outside mini: `&&` and `||` skip their right side when the left decides. */
  private readonly shortCircuit: boolean;
  /** The loops around the current statement, innermost last. */
  private readonly loops: LoopLabels[] = [];

  constructor(sourceNames: ReadonlySet<string>, shortCircuit: boolean) {
    this.sourceNames = sourceNames;
    this.names = new TacNameScopes(sourceNames);
    this.shortCircuit = shortCircuit;
  }

  /** The innermost loop. Break/continue outside a loop never reach TAC (SEM008). */
  private currentLoop(): LoopLabels {
    const loop = this.loops[this.loops.length - 1];
    if (loop === undefined) {
      throw new Error("Internal error: 'break' or 'continue' outside a loop");
    }
    return loop;
  }

  /** Generates a loop body with its break/continue targets. */
  private generateLoopBody(body: StatementNode, labels: LoopLabels): void {
    this.loops.push(labels);
    this.generateStatement(body);
    this.loops.pop();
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
      case "DeclList":
        node.declarations.forEach((declaration) => this.generateStatement(declaration));
        return;
      case "ExprStmt":
        return this.generateEffect(node.expression);
      case "For":
        return this.generateFor(node);
      case "DoWhile":
        return this.generateDoWhile(node);
      case "Break":
        this.emit({ kind: "Goto", label: this.currentLoop().breakLabel, sourceLine: node.line });
        return;
      case "Continue":
        this.emit({ kind: "Goto", label: this.currentLoop().continueLabel, sourceLine: node.line });
        return;
    }
  }

  /**
   * An expression used as a statement: only its side effect matters.
   * `x++;` and `++x;` both become just `x = x + 1` (no temporary).
   */
  private generateEffect(node: ExpressionNode): void {
    if (node.kind === "UpdateExpr") {
      this.emitIncrement(node);
      return;
    }
    this.generateExpression(node);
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
    this.generateLoopBody(node.body, { breakLabel: endLabel, continueLabel: startLabel });
    this.emit({ kind: "Goto", label: startLabel, sourceLine: line });
    this.emit({ kind: "Label", label: endLabel, sourceLine: line });
  }

  /**
   * for (init; c; update) S      code(init)
   *                              Lstart:
   *                              code(c)
   *                              ifFalse tc goto Lend      (left out if c is empty)
   *                              code(S)
   *                              Lnext:                    (continue jumps here)
   *                              code(update)
   *                              goto Lstart
   *                              Lend:                     (break jumps here)
   */
  private generateFor(node: ForNode): void {
    const line = node.line;
    const startLabel = this.newLabel();
    const nextLabel = this.newLabel();
    const endLabel = this.newLabel();
    const init = node.init;
    const declares = init !== null && (init.kind === "VarDecl" || init.kind === "DeclList");
    if (declares) this.names.enterBlock();
    if (init !== null) this.generateStatement(init);
    this.emit({ kind: "Label", label: startLabel, sourceLine: line });
    if (node.condition !== null) {
      const condition = this.generateExpression(node.condition);
      this.emit({ kind: "IfFalseGoto", condition, label: endLabel, sourceLine: line });
    }
    this.generateLoopBody(node.body, { breakLabel: endLabel, continueLabel: nextLabel });
    this.emit({ kind: "Label", label: nextLabel, sourceLine: line });
    if (node.update !== null) this.generateEffect(node.update);
    this.emit({ kind: "Goto", label: startLabel, sourceLine: line });
    this.emit({ kind: "Label", label: endLabel, sourceLine: line });
    if (declares) this.names.exitBlock();
  }

  /**
   * do S while (c);              Lstart:
   *                              code(S)
   *                              Lnext:                    (continue jumps here)
   *                              code(c)
   *                              ifTrue tc goto Lstart
   *                              Lend:                     (break jumps here)
   */
  private generateDoWhile(node: DoWhileNode): void {
    const line = node.line;
    const startLabel = this.newLabel();
    const nextLabel = this.newLabel();
    const endLabel = this.newLabel();
    this.emit({ kind: "Label", label: startLabel, sourceLine: line });
    this.generateLoopBody(node.body, { breakLabel: endLabel, continueLabel: nextLabel });
    this.emit({ kind: "Label", label: nextLabel, sourceLine: line });
    const condition = this.generateExpression(node.condition);
    this.emit({ kind: "IfTrueGoto", condition, label: startLabel, sourceLine: line });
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
      case "CharLiteral":
        return node.raw;
      case "AssignExpr":
        return this.generateAssignExpression(node);
      case "UpdateExpr":
        return this.generateUpdate(node);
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
        if (this.shortCircuit && (node.operator === "&&" || node.operator === "||")) {
          return this.generateShortCircuit(node);
        }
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

  /**
   * Short-circuit `a && b` (C, C++, Java)    `a || b`
   *   code(a)                                code(a)
   *   t = false                              t = true
   *   ifFalse ta goto Lskip                  ifTrue ta goto Lskip
   *   code(b)                                code(b)
   *   t = ta && tb                           t = ta || tb
   *   Lskip:                                 Lskip:
   * b is evaluated only if a does not decide the result already.
   */
  private generateShortCircuit(node: BinaryOpNode): string {
    const isAnd = node.operator === "&&";
    const line = node.line;
    const left = this.generateExpression(node.left);
    const target = this.newTemp();
    const skipLabel = this.newLabel();
    this.emit({ kind: "Assign", target, source: isAnd ? "false" : "true", sourceLine: line });
    const jump = isAnd ? "IfFalseGoto" : "IfTrueGoto";
    this.emit({ kind: jump, condition: left, label: skipLabel, sourceLine: line });
    const right = this.generateExpression(node.right);
    this.emit({ kind: "BinaryOp", target, left, operator: node.operator, right, sourceLine: line });
    this.emit({ kind: "Label", label: skipLabel, sourceLine: line });
    return target;
  }

  /**
   * x = e     code(e); x = te            result: x
   * x += e    code(e); x = x + te        result: x   (same for -= *= /= %=)
   */
  private generateAssignExpression(node: AssignExprNode): string {
    const value = this.generateExpression(node.value);
    const target = this.names.nameOf(node.target.name);
    const sourceLine = node.line;
    if (node.operator === "=") {
      this.emit({ kind: "Assign", target, source: value, sourceLine });
    } else {
      const operator = COMPOUND_OPERATORS[node.operator];
      this.emit({ kind: "BinaryOp", target, left: target, operator, right: value, sourceLine });
    }
    return target;
  }

  /**
   * ++x   x = x + 1             result: x       (the new value)
   * x++   t = x; x = x + 1      result: t       (the old value)
   */
  private generateUpdate(node: UpdateExprNode): string {
    if (node.prefix) {
      return this.emitIncrement(node);
    }
    const old = this.newTemp();
    const source = this.names.nameOf(node.target.name);
    this.emit({ kind: "Assign", target: old, source, sourceLine: node.line });
    this.emitIncrement(node);
    return old;
  }

  /** Emits `x = x + 1` (or `x = x - 1`) and returns x's TAC name. */
  private emitIncrement(node: UpdateExprNode): string {
    const name = this.variable(node.target);
    const operator = node.operator === "++" ? "+" : "-";
    this.emit({
      kind: "BinaryOp",
      target: name,
      left: name,
      operator,
      right: "1",
      sourceLine: node.line,
    });
    return name;
  }

  /** The TAC name of a variable use. */
  private variable(node: IdentifierNode): string {
    return this.names.nameOf(node.name);
  }
}
