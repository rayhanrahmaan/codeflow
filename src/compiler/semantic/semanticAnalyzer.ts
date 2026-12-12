/**
 * Phase 5: Semantic Analyzer.
 *
 * Walks the AST from top to bottom (the order the program is written), and:
 *   - fills the symbol table (a new scope for every Block),
 *   - checks that every variable is declared, visible, and declared once per scope,
 *   - computes the type of every expression and checks the type rules,
 *   - checks assignments and if/while conditions,
 *   - (C, C++, Java) checks for/do-while, break/continue, ++/--, compound
 *     assignments, and narrowing conversions.
 *
 * Mode-specific rules come from LanguageRules (see typeRules.ts); with the
 * default mini rules every check and message is exactly the original one.
 *
 * Problems are collected as diagnostics; nothing is thrown. Expressions that
 * already have an error get the internal type "error", which suppresses
 * follow-up errors (see typeRules.ts).
 */
import {
  COMPOUND_OPERATORS,
  type AssignExprNode,
  type AssignNode,
  type BinaryOpNode,
  type BlockNode,
  type ExpressionNode,
  type ExprStmtNode,
  type ForNode,
  type IdentifierNode,
  type ProgramNode,
  type StatementNode,
  type TypeName,
  type UnaryOpNode,
  type UpdateExprNode,
  type VarDeclNode,
} from "../ast/astTypes";
import { createDiagnostic, type Diagnostic } from "../diagnostics/diagnostic";
import {
  SEM_INVALID_ASSIGNMENT,
  SEM_INVALID_LOGICAL_OPERAND,
  SEM_JUMP_OUTSIDE_LOOP,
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
} from "../diagnostics/errorCodes";
import { DEFAULT_LANGUAGE, LANGUAGE_RULES, type Language, type LanguageRules } from "../language";
import {
  SymbolTable,
  type SymbolEntry,
  type SymbolTableSnapshot,
} from "../symbolTable/symbolTable";
import {
  binaryResultType,
  canIncrement,
  conversion,
  isCondition,
  isLogicalOperator,
  typeAfterOperandError,
  unaryResultType,
  type ExpressionType,
} from "./typeRules";

/** Output of Phase 5 (the symbol table is Phase 4's output, filled during this walk). */
export interface SemanticResult {
  errors: Diagnostic[];
  warnings: Diagnostic[];
  symbolTable: SymbolTableSnapshot;
}

/** Which statement a condition belongs to (used in SEM006 messages). */
type ConditionOwner = "if" | "while" | "for" | "do-while";

/**
 * Runs semantic analysis on a (possibly partial) AST with the rules of
 * `language` (default "mini"). Never throws for bad programs.
 */
export function analyze(
  program: ProgramNode,
  language: Language = DEFAULT_LANGUAGE,
): SemanticResult {
  const analyzer = new SemanticAnalyzer(LANGUAGE_RULES[language]);
  for (const statement of program.statements) {
    analyzer.checkStatement(statement);
  }
  return analyzer.result();
}

class SemanticAnalyzer {
  private readonly rules: LanguageRules;
  private readonly table = new SymbolTable();
  /** How many loops enclose the current statement (break/continue need at least one). */
  private loopDepth = 0;
  private readonly errors: Diagnostic[] = [];
  private readonly warnings: Diagnostic[] = [];
  /** Variables that have received a value (by initializer or assignment) so far. */
  private readonly assigned = new Set<SymbolEntry>();
  /** Variables already warned about (SEMW02 is reported once per variable). */
  private readonly warnedUnassigned = new Set<SymbolEntry>();

  constructor(rules: LanguageRules) {
    this.rules = rules;
  }

  /** A type as the current language writes it: bool is `boolean` in Java. */
  private show(type: ExpressionType): string {
    return type === "bool" ? this.rules.boolName : type;
  }

  result(): SemanticResult {
    return { errors: this.errors, warnings: this.warnings, symbolTable: this.table.snapshot() };
  }

  private error(code: string, message: string, line: number, column: number): void {
    this.errors.push(createDiagnostic("semantic", "error", code, message, line, column));
  }

  private warning(code: string, message: string, line: number, column: number): void {
    this.warnings.push(createDiagnostic("semantic", "warning", code, message, line, column));
  }

  // ---------------------------------------------------------------------------
  // Statements
  // ---------------------------------------------------------------------------

  /** Checks one statement. One `case` per statement kind. */
  checkStatement(node: StatementNode): void {
    switch (node.kind) {
      case "VarDecl":
        return this.checkDeclaration(node);
      case "Assign":
        return this.checkAssignment(node);
      case "If":
        this.checkCondition(node.condition, "if");
        this.checkStatement(node.thenBranch);
        if (node.elseBranch !== null) this.checkStatement(node.elseBranch);
        return;
      case "While":
        this.checkCondition(node.condition, "while");
        this.checkLoopBody(node.body);
        return;
      case "Print":
        this.checkExpression(node.expression); // any type may be printed
        return;
      case "Block":
        return this.checkBlock(node);
      case "DeclList":
        node.declarations.forEach((declaration) => this.checkDeclaration(declaration));
        return;
      case "ExprStmt":
        return this.checkExpressionStatement(node);
      case "For":
        return this.checkFor(node);
      case "DoWhile":
        this.checkLoopBody(node.body);
        this.checkCondition(node.condition, "do-while");
        return;
      case "Break":
      case "Continue":
        return this.checkJump(node.kind === "Break" ? "break" : "continue", node.line, node.column);
    }
  }

  /** A loop body: `break` and `continue` are allowed inside it. */
  private checkLoopBody(body: StatementNode): void {
    this.loopDepth++;
    this.checkStatement(body);
    this.loopDepth--;
  }

  /** `break;` / `continue;` must be inside a loop (SEM008). */
  private checkJump(keyword: "break" | "continue", line: number, column: number): void {
    if (this.loopDepth === 0) {
      const message = `'${keyword}' is only allowed inside a loop (while, do-while or for)`;
      this.error(SEM_JUMP_OUTSIDE_LOOP, message, line, column);
    }
  }

  /**
   * for (init; condition; update) body
   * A declaration in `init` opens a scope that covers the whole loop. The
   * parts are checked in the order they run: init, condition, body, update.
   */
  private checkFor(node: ForNode): void {
    const init = node.init;
    const declares = init !== null && (init.kind === "VarDecl" || init.kind === "DeclList");
    if (declares) this.table.enterScope(node.line);
    if (init !== null) this.checkStatement(init);
    if (node.condition !== null) this.checkCondition(node.condition, "for");
    this.checkLoopBody(node.body);
    if (node.update !== null) this.checkExpression(node.update);
    if (declares) this.table.exitScope(node.endLine);
  }

  /** `expression;`: warn (SEMW05) if it has no effect, e.g. `x + 1;`. */
  private checkExpressionStatement(node: ExprStmtNode): void {
    this.checkExpression(node.expression);
    const kind = node.expression.kind;
    if (kind !== "AssignExpr" && kind !== "UpdateExpr") {
      const message = "The result of this expression is not used";
      this.warning(SEMW_UNUSED_RESULT, message, node.line, node.column);
    }
  }

  /** A block opens a new scope at '{' and closes it at '}'. */
  private checkBlock(node: BlockNode): void {
    this.table.enterScope(node.line);
    for (const statement of node.statements) {
      this.checkStatement(statement);
    }
    this.table.exitScope(node.endLine);
  }

  /**
   * `type name (= init)?;`
   * The initializer is checked FIRST, before the name exists, so
   * `int x = x;` reports x as undeclared. Then the name is declared
   * (SEM002 if it already exists in this scope, SEMW01 if it shadows),
   * and finally the initializer type must be assignable (SEM005).
   */
  private checkDeclaration(node: VarDeclNode): void {
    const initType = node.initializer === null ? null : this.checkExpression(node.initializer);

    const result = this.table.declare(node.name, node.varType, node.line, node.column);
    if (!result.ok) {
      this.error(
        SEM_REDECLARATION,
        `Variable '${node.name}' is already declared in this scope (first declared at line ${result.existing.lineDeclared})`,
        node.line,
        node.column,
      );
    } else if (result.shadowed !== null) {
      this.warning(
        SEMW_SHADOWING,
        `Variable '${node.name}' shadows the variable declared at line ${result.shadowed.lineDeclared} in scope #${result.shadowed.scopeId}`,
        node.line,
        node.column,
      );
    }

    if (initType !== null) {
      this.checkStore(node.varType, initType, node.name, node.line, node.column);
      if (result.ok) this.assigned.add(result.entry);
    }
  }

  /**
   * Can `value` be stored in variable `name` of type `target`?
   * SEM005 if not; SEMW04 for an allowed narrowing (C, C++).
   */
  private checkStore(
    target: TypeName,
    value: ExpressionType,
    name: string,
    line: number,
    column: number,
  ): void {
    const outcome = conversion(target, value, this.rules);
    if (outcome === "error") {
      this.error(
        SEM_INVALID_ASSIGNMENT,
        `Cannot assign '${this.show(value)}' to variable '${name}' of type '${this.show(target)}'`,
        line,
        column,
      );
    } else if (outcome === "narrowing") {
      this.warning(
        SEMW_NARROWING,
        `Implicit conversion from '${value}' to '${target}' in assignment to '${name}' drops the fractional part`,
        line,
        column,
      );
    }
  }

  /** `name = value;`: the name must be visible and the value type assignable to it. */
  private checkAssignment(node: AssignNode): void {
    const entry = this.resolve(node.name, node.line, node.column);
    const valueType = this.checkExpression(node.value);
    if (entry === null) {
      return; // already reported as undeclared / out of scope
    }
    this.checkStore(entry.type, valueType, node.name, node.line, node.column);
    this.assigned.add(entry);
  }

  /**
   * Conditions of if/while/for/do-while: bool in mini and Java; any number
   * or bool in C and C++ (SEM006).
   */
  private checkCondition(condition: ExpressionNode, statement: ConditionOwner): void {
    const type = this.checkExpression(condition);
    if (type !== "error" && !isCondition(type, this.rules)) {
      this.error(
        SEM_NON_BOOL_CONDITION,
        `Condition of '${statement}' must be '${this.rules.boolName}' but found '${this.show(type)}'`,
        condition.line,
        condition.column,
      );
    }
  }

  /**
   * Finds the variable a name refers to, reporting an error if it is not visible:
   *   - found in an open scope      -> OK
   *   - found only in a closed scope -> SEM003 scope violation
   *   - not found at all             -> SEM001 undeclared
   */
  private resolve(name: string, line: number, column: number): SymbolEntry | null {
    const entry = this.table.lookup(name);
    if (entry !== null) {
      return entry;
    }
    const closed = this.table.findInClosedScopes(name);
    if (closed !== null) {
      this.error(
        SEM_SCOPE_VIOLATION,
        `Variable '${name}' is not visible here; it was declared at line ${closed.lineDeclared} inside block scope #${closed.scopeId}, which has ended`,
        line,
        column,
      );
    } else {
      this.error(SEM_UNDECLARED, `Variable '${name}' is used but never declared`, line, column);
    }
    return null;
  }

  // ---------------------------------------------------------------------------
  // Expressions
  // ---------------------------------------------------------------------------

  /** Returns the type of an expression, reporting any type errors inside it. */
  private checkExpression(node: ExpressionNode): ExpressionType {
    switch (node.kind) {
      case "IntLiteral":
        return "int";
      case "FloatLiteral":
        return this.rules.floatLiteralType;
      case "BoolLiteral":
        return "bool";
      case "CharLiteral":
        return "char";
      case "AssignExpr":
        return this.checkAssignExpression(node);
      case "UpdateExpr":
        return this.checkUpdate(node);
      case "Identifier":
        return this.checkIdentifier(node);
      case "UnaryOp":
        return this.checkUnary(node);
      case "BinaryOp":
        return this.checkBinary(node);
    }
  }

  /** A variable use: it must be visible; warn (once) if it has no value yet (SEMW02). */
  private checkIdentifier(node: IdentifierNode): ExpressionType {
    const entry = this.resolve(node.name, node.line, node.column);
    if (entry === null) {
      return "error";
    }
    if (!this.assigned.has(entry) && !this.warnedUnassigned.has(entry)) {
      this.warnedUnassigned.add(entry);
      this.warning(
        SEMW_USED_BEFORE_ASSIGNMENT,
        `Variable '${node.name}' is used before any value is assigned to it`,
        node.line,
        node.column,
      );
    }
    return entry.type;
  }

  /** `!e` needs bool (SEM007); `-e` needs a number (SEM004). */
  private checkUnary(node: UnaryOpNode): ExpressionType {
    const operandType = this.checkExpression(node.operand);
    if (operandType === "error") {
      return typeAfterOperandError(node.operator);
    }
    const result = unaryResultType(node.operator, operandType, this.rules);
    if (result !== null) {
      return result;
    }
    if (node.operator === "!") {
      const message = `Operator '!' requires a ${this.rules.boolName} operand but found '${this.show(operandType)}'`;
      this.error(SEM_INVALID_LOGICAL_OPERAND, message, node.line, node.column);
    } else {
      const message = `Operator '-' cannot be applied to '${this.show(operandType)}'`;
      this.error(SEM_TYPE_MISMATCH, message, node.line, node.column);
    }
    return typeAfterOperandError(node.operator);
  }

  /** `left op right`: both sides are checked first, then the operator's type rule. */
  private checkBinary(node: BinaryOpNode): ExpressionType {
    const left = this.checkExpression(node.left);
    const right = this.checkExpression(node.right);
    this.warnOnDivisionByZero(node);

    if (left === "error" || right === "error") {
      return typeAfterOperandError(node.operator); // already reported: stay silent
    }
    const result = binaryResultType(node.operator, left, right, this.rules);
    if (result !== null) {
      return result;
    }

    if (isLogicalOperator(node.operator)) {
      const wrong = [left, right].filter((type) => !isCondition(type, this.rules));
      const found = [...new Set(wrong)].map((type) => `'${this.show(type)}'`).join(" and ");
      const message = `Operator '${node.operator}' requires ${this.rules.boolName} operands but found ${found}`;
      this.error(SEM_INVALID_LOGICAL_OPERAND, message, node.line, node.column);
    } else {
      this.reportOperatorMismatch(node.operator, left, right, node.line, node.column);
    }
    return typeAfterOperandError(node.operator);
  }

  /** SEM004: `Operator '+' cannot be applied to 'int' and 'bool'`. */
  private reportOperatorMismatch(
    operator: string,
    left: TypeName,
    right: TypeName,
    line: number,
    column: number,
  ): void {
    const message = `Operator '${operator}' cannot be applied to '${this.show(left)}' and '${this.show(right)}'`;
    this.error(SEM_TYPE_MISMATCH, message, line, column);
  }

  /**
   * `x = e`, `x += e`, ... used as an expression (C, C++, Java). The value is
   * the new value of x, so the type is x's type.
   *   =    like an assignment statement (SEM005 / SEMW04)
   *   op=  `x op e` must be allowed (SEM004); the result is converted back to
   *        x's type silently, as C and Java do for compound assignment.
   */
  private checkAssignExpression(node: AssignExprNode): ExpressionType {
    const { target } = node;
    if (node.operator === "=") {
      const entry = this.resolve(target.name, target.line, target.column);
      const valueType = this.checkExpression(node.value);
      if (entry === null) return "error";
      this.checkStore(entry.type, valueType, target.name, node.line, node.column);
      this.assigned.add(entry);
      return entry.type;
    }
    const targetType = this.checkIdentifier(target); // reads x first
    const valueType = this.checkExpression(node.value);
    if (targetType === "error" || valueType === "error") return targetType;
    const operator = COMPOUND_OPERATORS[node.operator];
    if (binaryResultType(operator, targetType, valueType, this.rules) === null) {
      this.reportOperatorMismatch(node.operator, targetType, valueType, node.line, node.column);
    }
    this.markAssigned(target.name);
    return targetType;
  }

  /** `++x`, `x--`, ...: x must be a number variable (SEM004). */
  private checkUpdate(node: UpdateExprNode): ExpressionType {
    const type = this.checkIdentifier(node.target);
    if (type === "error") return "error";
    if (!canIncrement(type)) {
      const message = `Operator '${node.operator}' cannot be applied to '${this.show(type)}'`;
      this.error(SEM_TYPE_MISMATCH, message, node.line, node.column);
    }
    this.markAssigned(node.target.name);
    return type;
  }

  /** Records that the visible variable `name` now has a value. */
  private markAssigned(name: string): void {
    const entry = this.table.lookup(name);
    if (entry !== null) this.assigned.add(entry);
  }

  /** SEMW03: `x / 0` or `x % 0` with a literal zero on the right. */
  private warnOnDivisionByZero(node: BinaryOpNode): void {
    if (node.operator !== "/" && node.operator !== "%") {
      return;
    }
    const right = node.right;
    const isLiteralZero =
      (right.kind === "IntLiteral" || right.kind === "FloatLiteral") && right.value === 0;
    if (isLiteralZero) {
      const message = `Division by zero: the right operand of '${node.operator}' is the literal ${right.raw}`;
      this.warning(SEMW_DIVISION_BY_ZERO, message, node.line, node.column);
    }
  }
}
