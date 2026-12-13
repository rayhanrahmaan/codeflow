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
 * break/continue, `++ --`, compound assignment, assignment expressions,
 * SHORT-CIRCUIT `&&`/`||` (the right side runs only when needed), functions
 * (`func f:` ... `end func`, `param`, `call`, `return`) and arrays
 * (`array a[n]`, `t = a[i]`, `a[i] = x`), and input/output: printf / scanf,
 * cout / cin and System.out / Scanner (`print "fmt", x`, `read x`). Java's
 * class adds no code of its own: its methods become functions. Mini keeps
 * its original code: `&&`/`||` are plain TAC operations there.
 *
 * Variable names: a variable keeps its source name, unless it shadows an
 * outer variable; then it is renamed with its scope id (`x` -> `x_1`).
 * See tacNames.ts.
 */
import {
  COMPOUND_OPERATORS,
  SCANNER_METHODS,
  type ArrayDeclNode,
  type ArrayLengthNode,
  type ScannerReadNode,
  type AssignExprNode,
  type BinaryOpNode,
  type CallNode,
  type DoWhileNode,
  type ExpressionNode,
  type ForNode,
  type FunctionDeclNode,
  type IdentifierNode,
  type IfNode,
  type IndexNode,
  type InputNode,
  type OutputNode,
  type ProgramNode,
  type StatementNode,
  type TypeName,
  type UpdateExprNode,
  type WhileNode,
} from "../ast/astTypes";
import { DEFAULT_LANGUAGE, LANGUAGE_RULES, type Language } from "../language";
import { collectDeclaredNames, TacNameScopes } from "./tacNames";
import type {
  OutputStyle,
  TacInstruction,
  TacOutputPart,
  TacProgram,
  TacVariableTypes,
} from "./tacTypes";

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
  return generateTacProgram(program, language).instructions;
}

/** Like `generateTac`, plus the declared type of every TAC variable (for the VM). */
export function generateTacProgram(
  program: ProgramNode,
  language: Language = DEFAULT_LANGUAGE,
): TacProgram {
  const shortCircuit = LANGUAGE_RULES[language].extendedSyntax;
  const style: OutputStyle = language === "cpp" || language === "java" ? language : "c";
  const generator = new TacGenerator(collectDeclaredNames(program.statements), shortCircuit, style);
  for (const statement of program.statements) {
    generator.generateStatement(statement);
  }
  return { instructions: generator.instructions, variableTypes: generator.variableTypes };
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
  /** Declared types of the TAC variables, per function ("" = outside functions). */
  readonly variableTypes: TacVariableTypes = { "": {} };
  /** How values without a conversion are printed (C++ cout, Java). */
  private readonly style: OutputStyle;
  /** The function being generated ("" outside functions). */
  private currentFunction = "";
  /** Sizes of the arrays of the current function, by TAC name (for Java's a.length). */
  private arraySizes = new Map<string, number>();

  /** Declares a source variable and records the type of its TAC name. */
  private declare(name: string, type: TypeName): string {
    const tacName = this.names.declare(name);
    this.variableTypes[this.currentFunction][tacName] = type;
    return tacName;
  }

  constructor(sourceNames: ReadonlySet<string>, shortCircuit: boolean, style: OutputStyle) {
    this.sourceNames = sourceNames;
    this.names = new TacNameScopes(sourceNames);
    this.shortCircuit = shortCircuit;
    this.style = style;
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
        const target = this.declare(node.name, node.varType);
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
      case "ArrayDecl":
        return this.generateArrayDecl(node);
      case "FunctionDecl":
        return this.generateFunction(node);
      case "Return": {
        const value = node.value === null ? null : this.generateExpression(node.value);
        this.emit({ kind: "Return", value, sourceLine: node.line });
        return;
      }
      case "Include":
      case "Using":
      case "Import":
        return; // only tell the compiler which library names exist
      case "ScannerDecl":
        return; // a Scanner has no value; its methods emit `read`
      case "ClassDecl":
        node.methods.forEach((method) => this.generateFunction(method));
        return;
      case "Output":
        return this.generateOutput(node);
      case "Input":
        return this.generateInput(node);
    }
  }

  /**
   * printf("x=%d\n", e)     code(e)
   *                         print "x=%d\n", te
   * The values are computed first, left to right, then printed by one instruction.
   */
  private generateOutput(node: OutputNode): void {
    const parts: TacOutputPart[] = node.items.map((item) =>
      item.kind === "StringLiteral"
        ? { kind: "text", text: item.value }
        : {
            kind: "value",
            operand: this.generateExpression(item.value),
            conversion: item.conversion,
          },
    );
    this.emit({ kind: "Output", parts, style: this.style, sourceLine: node.line });
  }

  /**
   * scanf("%d", &x)         read x
   * scanf("%d", &a[i])      code(i); read t; a[ti] = t
   * Each `read` takes the next value of the target's declared type.
   */
  private generateInput(node: InputNode): void {
    const sourceLine = node.line;
    for (const { target } of node.targets) {
      if (target.kind === "Identifier") {
        const name = this.variable(target);
        this.emit({ kind: "Read", target: name, valueType: this.typeOf(name), sourceLine });
        continue;
      }
      const array = this.variable(target.array);
      const index = this.generateExpression(target.index);
      const value = this.newTemp();
      const source = `${target.array.name}[...]`;
      this.emit({ kind: "Read", target: value, valueType: this.typeOf(array), sourceLine, source });
      this.emit({ kind: "ArrayStore", array, index, value, sourceLine });
    }
  }

  /** The declared type of a TAC variable of the current function (element type for arrays). */
  private typeOf(tacName: string): TypeName {
    return this.variableTypes[this.currentFunction][tacName] ?? "int";
  }

  /**
   * int f(int a, int b) { S }     func f(a, b):
   *                               code(S)
   *                               end func
   * The parameters and the body's top-level statements share one scope.
   */
  private generateFunction(node: FunctionDeclNode): void {
    this.names.enterFunction();
    this.currentFunction = node.name;
    this.variableTypes[node.name] = {};
    this.arraySizes = new Map();
    const params = node.params.map((param) => this.declare(param.name, param.paramType));
    const { name, returnType } = node;
    this.emit({ kind: "FunctionBegin", name, params, returnType, sourceLine: node.line });
    node.body.statements.forEach((statement) => this.generateStatement(statement));
    this.emit({ kind: "FunctionEnd", name, sourceLine: node.body.endLine });
    this.names.exitBlock();
    this.currentFunction = "";
  }

  /**
   * int a[3] = {e0, e1};          code(e0); code(e1)
   *                               array a[3]
   *                               a[0] = te0
   *                               a[1] = te1
   */
  private generateArrayDecl(node: ArrayDeclNode): void {
    const values = (node.initializer ?? []).map((value) => this.generateExpression(value));
    const array = this.declare(node.name, node.elementType);
    this.arraySizes.set(array, node.size);
    const sourceLine = node.line;
    this.emit({
      kind: "ArrayDecl",
      array,
      size: node.size,
      elementType: node.elementType,
      sourceLine,
    });
    values.forEach((value, index) =>
      this.emit({ kind: "ArrayStore", array, index: String(index), value, sourceLine }),
    );
  }

  /**
   * An expression used as a statement: only its side effect matters.
   * `x++;` and `++x;` both become just `x = x + 1` (no temporary).
   */
  private generateEffect(node: ExpressionNode): void {
    if (node.kind === "UpdateExpr" && node.target.kind === "Identifier") {
      this.emitIncrement(node, node.target);
      return;
    }
    if (node.kind === "Call") {
      const argCount = this.generateArguments(node);
      this.emitCall(node, null, argCount);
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
      case "Index":
        return this.generateLoad(node);
      case "Call": {
        const argCount = this.generateArguments(node);
        const target = this.newTemp();
        this.emitCall(node, target, argCount);
        return target;
      }
      case "BoolLiteral":
        return node.value ? "true" : "false";
      case "Identifier":
        return this.names.nameOf(node.name);
      case "ScannerRead":
        return this.generateScannerRead(node);
      case "ArrayLength":
        return this.arrayLength(node);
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
    if (node.target.kind === "Index") {
      return this.generateElementAssign(node, node.target);
    }
    const value = this.generateExpression(node.value);
    const target = this.variable(node.target);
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
    const target = node.target;
    if (target.kind === "Index") {
      return this.generateElementUpdate(node, target);
    }
    if (node.prefix) {
      return this.emitIncrement(node, target);
    }
    const old = this.newTemp();
    const source = this.variable(target);
    this.emit({ kind: "Assign", target: old, source, sourceLine: node.line });
    this.emitIncrement(node, target);
    return old;
  }

  /** Emits `x = x + 1` (or `x = x - 1`) and returns x's TAC name. */
  private emitIncrement(node: UpdateExprNode, target: IdentifierNode): string {
    const name = this.variable(target);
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

  /** a[i]   code(i); t = a[ti]   result: t */
  private generateLoad(node: IndexNode): string {
    const array = this.variable(node.array);
    const index = this.generateExpression(node.index);
    const target = this.newTemp();
    this.emit({ kind: "ArrayLoad", target, array, index, sourceLine: node.line });
    return target;
  }

  /**
   * a[i] = e     code(i); code(e); a[ti] = te                       result: te
   * a[i] += e    code(i); t1 = a[ti]; code(e); t2 = t1 + te; a[ti] = t2   result: t2
   * The index is evaluated once, before the value.
   */
  private generateElementAssign(node: AssignExprNode, target: IndexNode): string {
    const array = this.variable(target.array);
    const index = this.generateExpression(target.index);
    const sourceLine = node.line;
    if (node.operator === "=") {
      const value = this.generateExpression(node.value);
      this.emit({ kind: "ArrayStore", array, index, value, sourceLine });
      return value;
    }
    const old = this.newTemp();
    this.emit({ kind: "ArrayLoad", target: old, array, index, sourceLine });
    const value = this.generateExpression(node.value);
    const result = this.newTemp();
    const operator = COMPOUND_OPERATORS[node.operator];
    this.emit({ kind: "BinaryOp", target: result, left: old, operator, right: value, sourceLine });
    this.emit({ kind: "ArrayStore", array, index, value: result, sourceLine });
    return result;
  }

  /**
   * a[i]++ / ++a[i]    code(i); t1 = a[ti]; t2 = t1 + 1; a[ti] = t2
   * result: t1 (postfix, the old value) or t2 (prefix, the new value)
   */
  private generateElementUpdate(node: UpdateExprNode, target: IndexNode): string {
    const array = this.variable(target.array);
    const index = this.generateExpression(target.index);
    const sourceLine = node.line;
    const old = this.newTemp();
    this.emit({ kind: "ArrayLoad", target: old, array, index, sourceLine });
    const updated = this.newTemp();
    const operator = node.operator === "++" ? "+" : "-";
    this.emit({ kind: "BinaryOp", target: updated, left: old, operator, right: "1", sourceLine });
    this.emit({ kind: "ArrayStore", array, index, value: updated, sourceLine });
    return node.prefix ? updated : old;
  }

  /**
   * f(e1, ..., en)     code(e1) ... code(en)
   *                    param te1 ... param ten
   *                    t = call f, n          (or `call f, n` when target is null)
   * All arguments are evaluated BEFORE the first `param`, so a call inside an
   * argument cannot mix its params with ours.
   */
  private generateArguments(node: CallNode): number {
    const args = node.args.map((arg) => this.generateExpression(arg));
    args.forEach((value) => this.emit({ kind: "Param", value, sourceLine: node.line }));
    return args.length;
  }

  /** Emits the `call` of a call whose arguments were just passed. */
  private emitCall(node: CallNode, target: string | null, argCount: number): void {
    this.emit({ kind: "Call", target, callee: node.callee, argCount, sourceLine: node.line });
  }

  /**
   * sc.nextInt()      read t
   * The temporary holds the value read; its type is the method's type.
   */
  private generateScannerRead(node: ScannerReadNode): string {
    const target = this.newTemp();
    const valueType = SCANNER_METHODS[node.method];
    const source = `${node.scanner}.${node.method}()`;
    this.emit({ kind: "Read", target, valueType, sourceLine: node.line, source });
    return target;
  }

  /** a.length is a constant: the size from the array's declaration. */
  private arrayLength(node: ArrayLengthNode): string {
    return String(this.arraySizes.get(this.variable(node.array)) ?? 0);
  }

  /** The TAC name of a variable use. */
  private variable(node: IdentifierNode): string {
    return this.names.nameOf(node.name);
  }
}
