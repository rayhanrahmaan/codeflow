/**
 * Phase 5: Semantic Analyzer.
 *
 * Walks the AST from top to bottom (the order the program is written), and:
 *   - fills the symbol table (a new scope for every Block),
 *   - checks that every variable is declared, visible, and declared once per scope,
 *   - computes the type of every expression and checks the type rules,
 *   - checks assignments and if/while conditions.
 *
 * Problems are collected as diagnostics; nothing is thrown. Expressions that
 * already have an error get the internal type "error", which suppresses
 * follow-up errors (see typeRules.ts).
 */
import type {
  AssignNode,
  BinaryOpNode,
  BlockNode,
  ExpressionNode,
  IdentifierNode,
  ProgramNode,
  StatementNode,
  UnaryOpNode,
  VarDeclNode,
} from "../ast/astTypes";
import { createDiagnostic, type Diagnostic } from "../diagnostics/diagnostic";
import {
  SEM_INVALID_ASSIGNMENT,
  SEM_INVALID_LOGICAL_OPERAND,
  SEM_NON_BOOL_CONDITION,
  SEM_REDECLARATION,
  SEM_SCOPE_VIOLATION,
  SEM_TYPE_MISMATCH,
  SEM_UNDECLARED,
  SEMW_DIVISION_BY_ZERO,
  SEMW_SHADOWING,
  SEMW_USED_BEFORE_ASSIGNMENT,
} from "../diagnostics/errorCodes";
import {
  SymbolTable,
  type SymbolEntry,
  type SymbolTableSnapshot,
} from "../symbolTable/symbolTable";
import {
  binaryResultType,
  isAssignable,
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

/** Runs semantic analysis on a (possibly partial) AST. Never throws for bad programs. */
export function analyze(program: ProgramNode): SemanticResult {
  const analyzer = new SemanticAnalyzer();
  for (const statement of program.statements) {
    analyzer.checkStatement(statement);
  }
  return analyzer.result();
}

class SemanticAnalyzer {
  private readonly table = new SymbolTable();
  private readonly errors: Diagnostic[] = [];
  private readonly warnings: Diagnostic[] = [];
  /** Variables that have received a value (by initializer or assignment) so far. */
  private readonly assigned = new Set<SymbolEntry>();
  /** Variables already warned about (SEMW02 is reported once per variable). */
  private readonly warnedUnassigned = new Set<SymbolEntry>();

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
        this.checkStatement(node.body);
        return;
      case "Print":
        this.checkExpression(node.expression); // any type may be printed
        return;
      case "Block":
        return this.checkBlock(node);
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
      if (!isAssignable(node.varType, initType)) {
        this.error(
          SEM_INVALID_ASSIGNMENT,
          `Cannot assign '${initType}' to variable '${node.name}' of type '${node.varType}'`,
          node.line,
          node.column,
        );
      }
      if (result.ok) this.assigned.add(result.entry);
    }
  }

  /** `name = value;`: the name must be visible and the value type assignable to it. */
  private checkAssignment(node: AssignNode): void {
    const entry = this.resolve(node.name, node.line, node.column);
    const valueType = this.checkExpression(node.value);
    if (entry === null) {
      return; // already reported as undeclared / out of scope
    }
    if (!isAssignable(entry.type, valueType)) {
      this.error(
        SEM_INVALID_ASSIGNMENT,
        `Cannot assign '${valueType}' to variable '${node.name}' of type '${entry.type}'`,
        node.line,
        node.column,
      );
    }
    this.assigned.add(entry);
  }

  /** if/while conditions must have type bool (SEM006). */
  private checkCondition(condition: ExpressionNode, statement: "if" | "while"): void {
    const type = this.checkExpression(condition);
    if (type !== "bool" && type !== "error") {
      this.error(
        SEM_NON_BOOL_CONDITION,
        `Condition of '${statement}' must be 'bool' but found '${type}'`,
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
        return "float";
      case "BoolLiteral":
        return "bool";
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
    const result = unaryResultType(node.operator, operandType);
    if (result !== null) {
      return result;
    }
    if (node.operator === "!") {
      const message = `Operator '!' requires a bool operand but found '${operandType}'`;
      this.error(SEM_INVALID_LOGICAL_OPERAND, message, node.line, node.column);
    } else {
      const message = `Operator '-' cannot be applied to '${operandType}'`;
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
    const result = binaryResultType(node.operator, left, right);
    if (result !== null) {
      return result;
    }

    if (isLogicalOperator(node.operator)) {
      const wrong = [left, right].filter((type) => type !== "bool");
      const found = [...new Set(wrong)].map((type) => `'${type}'`).join(" and ");
      const message = `Operator '${node.operator}' requires bool operands but found ${found}`;
      this.error(SEM_INVALID_LOGICAL_OPERAND, message, node.line, node.column);
    } else {
      const message = `Operator '${node.operator}' cannot be applied to '${left}' and '${right}'`;
      this.error(SEM_TYPE_MISMATCH, message, node.line, node.column);
    }
    return typeAfterOperandError(node.operator);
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
