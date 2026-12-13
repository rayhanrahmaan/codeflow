/**
 * Phase 5: Semantic Analyzer.
 *
 * Walks the AST from top to bottom (the order the program is written), and:
 *   - fills the symbol table (a new scope for every Block),
 *   - checks that every variable is declared, visible, and declared once per scope,
 *   - computes the type of every expression and checks the type rules,
 *   - checks assignments and if/while conditions,
 *   - (C, C++, Java) checks for/do-while, break/continue, ++/--, compound
 *     assignments, narrowing conversions, functions (calls, arguments,
 *     returns, missing return) and arrays (indexes, bounds, initializers).
 *   - (C) checks printf/scanf conversions against their arguments, the
 *     required headers (<stdio.h>, <stdbool.h>) and the entry point main.
 *   - (C++) checks <iostream> and `using namespace std;` (or `std::`) for
 *     cout/cin, that no void value is printed, and the entry point main.
 *   - (Java) checks the import for Scanner, Scanner reads and array.length,
 *     final variables, that no void value is printed, and the entry point
 *     `public static void main(String[] args)`.
 *
 * Functions are collected into the function table in a first pass, so a
 * function can be called before its definition and can call itself.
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
  SCANNER_METHODS,
  type ArrayDeclNode,
  type ArrayLengthNode,
  type ReturnType,
  type ScannerDeclNode,
  type ScannerReadNode,
  type AssignExprNode,
  type AssignNode,
  type AssignTarget,
  type BinaryOpNode,
  type BlockNode,
  type CallNode,
  type ExpressionNode,
  type ExprStmtNode,
  type ForNode,
  type FunctionDeclNode,
  type FormatConversion,
  type IdentifierNode,
  type IndexNode,
  type InputNode,
  type OutputNode,
  type ProgramNode,
  type ReturnNode,
  type StatementNode,
  type TypeName,
  type UnaryOpNode,
  type UpdateExprNode,
  type VarDeclNode,
} from "../ast/astTypes";
import { createDiagnostic, type Diagnostic } from "../diagnostics/diagnostic";
import {
  SEM_FINAL_ASSIGNMENT,
  SEM_ARGUMENT_COUNT,
  SEM_ARGUMENT_TYPE,
  SEM_INDEX_OUT_OF_BOUNDS,
  SEM_INVALID_ARRAY_USE,
  SEM_FORMAT_MISMATCH,
  SEM_INVALID_ASSIGNMENT,
  SEM_INVALID_MAIN,
  SEM_INVALID_RETURN,
  SEM_MISSING_INCLUDE,
  SEM_MISSING_RETURN,
  SEM_NON_INTEGER_INDEX,
  SEM_UNDEFINED_FUNCTION,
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
import {
  DEFAULT_LANGUAGE,
  LANGUAGE_INFO,
  LANGUAGE_RULES,
  type Language,
  type LanguageRules,
} from "../language";
import { FunctionTable, type FunctionEntry } from "../symbolTable/functionTable";
import {
  SymbolTable,
  type DeclareOptions,
  type SymbolEntry,
  type SymbolTableSnapshot,
} from "../symbolTable/symbolTable";
import { canCompleteNormally } from "./controlFlow";
import { formatAccepts, formatExpectation, type FormatUse } from "./formatRules";
import {
  binaryResultType,
  canIncrement,
  conversion,
  isCondition,
  isIntegral,
  isLogicalOperator,
  typeAfterOperandError,
  unaryResultType,
  type ExpressionType,
  type ValueType,
} from "./typeRules";

/** Output of Phase 5 (the symbol table is Phase 4's output, filled during this walk). */
export interface SemanticResult {
  errors: Diagnostic[];
  warnings: Diagnostic[];
  symbolTable: SymbolTableSnapshot;
  /** The function table (C, C++, Java); empty in mini. */
  functions: FunctionEntry[];
}

/** The type of a variable or array element, or "error" if it could not be resolved. */
type TargetType = TypeName | "error";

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
  const analyzer = new SemanticAnalyzer(language);
  analyzer.collectIncludes(program.statements);
  analyzer.defineFunctions(programFunctions(program.statements));
  for (const statement of program.statements) {
    analyzer.checkStatement(statement);
  }
  analyzer.checkEntryPoint();
  return analyzer.result();
}

/** The functions of a program: top-level ones (C, C++) and the methods of the class (Java). */
function programFunctions(statements: readonly StatementNode[]): FunctionDeclNode[] {
  return statements.flatMap((node) => {
    if (node.kind === "FunctionDecl") return [node];
    if (node.kind === "ClassDecl") return node.methods;
    return [];
  });
}

class SemanticAnalyzer {
  private readonly rules: LanguageRules;
  /** The mode's display name, e.g. "C", for messages. */
  private readonly languageName: string;
  /** Headers named by `#include` lines (C, C++). */
  private readonly includes = new Set<string>();
  /** Namespaces named by `using namespace` lines (C++). */
  private readonly usings = new Set<string>();
  /** Names imported by `import` lines (Java). */
  private readonly imports = new Set<string>();
  /** The Scanners declared so far in the current function (Java). */
  private scanners = new Set<string>();
  /** The definition of main (or of the first function named main), if any. */
  private mainNode: FunctionDeclNode | null = null;
  /** Headers already reported missing (SEM017 is reported once per header). */
  private readonly reportedHeaders = new Set<string>();
  private readonly table = new SymbolTable();
  private readonly functions = new FunctionTable();
  /** How many loops enclose the current statement (break/continue need at least one). */
  private loopDepth = 0;
  /** The function whose body is being checked, or null at the top level. */
  private currentFunction: FunctionDeclNode | null = null;
  private readonly errors: Diagnostic[] = [];
  private readonly warnings: Diagnostic[] = [];
  /** Variables that have received a value (by initializer or assignment) so far. */
  private readonly assigned = new Set<SymbolEntry>();
  /** Variables already warned about (SEMW02 is reported once per variable). */
  private readonly warnedUnassigned = new Set<SymbolEntry>();

  constructor(language: Language) {
    this.rules = LANGUAGE_RULES[language];
    this.languageName = LANGUAGE_INFO[language].displayName;
  }

  /**
   * First pass: remembers every `#include`d header and `using namespace`
   * (they may appear anywhere at the top level).
   */
  collectIncludes(statements: readonly StatementNode[]): void {
    for (const node of statements) {
      if (node.kind === "Include") this.includes.add(node.header);
      if (node.kind === "Using") this.usings.add(node.namespace);
      if (node.kind === "Import") this.imports.add(node.name);
    }
  }

  /**
   * C++: SEM017 if `form` is an unqualified std name (`cout`, not
   * `std::cout`) and there is no `using namespace std;`. Reported once.
   */
  private requireStd(form: string, line: number, column: number): void {
    if (!this.rules.stdNamespace || form.startsWith("std::") || this.usings.has("std")) return;
    if (this.reportedHeaders.has("namespace std")) return;
    this.reportedHeaders.add("namespace std");
    const message = `'${form}' needs 'using namespace std;' at the top of the file, or the prefix std::`;
    this.error(SEM_MISSING_INCLUDE, message, line, column);
  }

  /** The I/O statement's needs: its header, and in C++ namespace std. */
  private requireIo(form: string, line: number, column: number): void {
    const bare = form.startsWith("std::") ? form.slice("std::".length) : form;
    this.requireHeader(this.rules.ioHeader, bare, line, column);
    this.requireStd(form, line, column);
  }

  /**
   * SEM017 if `header` is needed (not null) but was never included. `what`
   * names the feature that needs it, e.g. "printf" or "bool".
   * Reported once per header, at its first use.
   */
  private requireHeader(header: string | null, what: string, line: number, column: number): void {
    if (header === null || this.includes.has(header) || this.reportedHeaders.has(header)) return;
    this.reportedHeaders.add(header);
    const message = `'${what}' needs #include <${header}> at the top of the file`;
    this.error(SEM_MISSING_INCLUDE, message, line, column);
  }

  /** `bool`, `true` and `false` need <stdbool.h> in C. */
  private requireBool(what: string, line: number, column: number): void {
    this.requireHeader(this.rules.boolHeader, what, line, column);
  }

  /**
   * SEM019 (C, C++, Java): the program must define main with the right
   * signature. Checked after everything else, so it is the last error in
   * the list.
   */
  checkEntryPoint(): void {
    if (!this.rules.requiresMain) return;
    const main = this.functions.lookup("main");
    if (main === null) {
      const body = this.rules.mainReturnType === "int" ? "{ ... return 0; }" : "{ ... }";
      const what = this.rules.topLevel === "class" ? "a main method" : "a main function";
      const message = `A ${this.languageName} program needs ${what}, e.g. ${this.rules.mainSignature} ${body}`;
      this.error(SEM_INVALID_MAIN, message, 1, 1);
      return;
    }
    if (this.rules.mainReturnType === "void") {
      this.checkJavaMain(main.returnType);
      return;
    }
    const { lineDeclared: line, columnDeclared: column } = main;
    if (main.returnType !== "int") {
      const message = `main must return int, not '${this.show(main.returnType)}'`;
      this.error(SEM_INVALID_MAIN, message, line, column);
    }
    if (main.params.length > 0) {
      const message = `main must have no parameters in this compiler: write ${this.rules.mainSignature}`;
      this.error(SEM_INVALID_MAIN, message, line, column);
    }
  }

  /**
   * Java: main must be written `public static void main(String[] args)`
   * (static is already required of every method by the parser).
   */
  private checkJavaMain(returnType: ReturnType): void {
    const node = this.mainNode;
    if (node === null) return;
    const problems: string[] = [];
    if (returnType !== "void") problems.push(`it returns '${this.show(returnType)}', not void`);
    if (!(node.modifiers ?? []).includes("public")) problems.push("it is not public");
    if (node.stringArgs === undefined) problems.push("it has no String[] args parameter");
    if (problems.length === 0) return;
    const message = `main must be declared ${this.rules.mainSignature}: ${problems.join(", ")}`;
    this.error(SEM_INVALID_MAIN, message, node.line, node.column);
  }

  /** A type as the current language writes it: bool is `boolean` in Java. */
  private show(type: ExpressionType): string {
    return type === "bool" ? this.rules.boolName : type;
  }

  result(): SemanticResult {
    return {
      errors: this.errors,
      warnings: this.warnings,
      symbolTable: this.table.snapshot(),
      functions: this.functions.snapshot(),
    };
  }

  /**
   * First pass: puts every top-level function in the function table.
   * A second definition with the same name is SEM002.
   */
  defineFunctions(functions: readonly FunctionDeclNode[]): void {
    for (const node of functions) {
      if (node.name === "main" && this.mainNode === null) this.mainNode = node;
      const result = this.functions.define({
        name: node.name,
        returnType: node.returnType,
        params: node.params.map((param) => ({ name: param.name, type: param.paramType })),
        lineDeclared: node.line,
        columnDeclared: node.column,
      });
      if (!result.ok) {
        const message = `Function '${node.name}' is already defined (first defined at line ${result.existing.lineDeclared})`;
        this.error(SEM_REDECLARATION, message, node.line, node.column);
      }
    }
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
        node.declarations.forEach((declaration) => this.checkStatement(declaration));
        return;
      case "ArrayDecl":
        return this.checkArrayDeclaration(node);
      case "FunctionDecl":
        return this.checkFunction(node);
      case "Return":
        return this.checkReturn(node);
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
      case "Include":
      case "Using":
      case "Import":
        return; // collected in the first pass
      case "Output":
        return this.checkOutput(node);
      case "Input":
        return this.checkInput(node);
      case "ClassDecl":
        node.methods.forEach((method) => this.checkFunction(method));
        return;
      case "ScannerDecl":
        return this.checkScannerDecl(node);
    }
  }

  /**
   * `Scanner sc = new Scanner(System.in);` (Java): needs
   * `import java.util.Scanner;` (SEM017, reported once); a second Scanner
   * with the same name in the same method is SEM002.
   */
  private checkScannerDecl(node: ScannerDeclNode): void {
    const imported = this.imports.has("java.util.Scanner") || this.imports.has("java.util.*");
    if (!imported && !this.reportedHeaders.has("java.util.Scanner")) {
      this.reportedHeaders.add("java.util.Scanner");
      const message = "'Scanner' needs import java.util.Scanner; at the top of the file";
      this.error(SEM_MISSING_INCLUDE, message, node.line, node.column);
    }
    if (this.scanners.has(node.name)) {
      const message = `Scanner '${node.name}' is already declared in this method`;
      this.error(SEM_REDECLARATION, message, node.line, node.column);
    }
    this.scanners.add(node.name);
  }

  /**
   * printf (C) / cout (C++): needs its header (SEM017) and in C++ namespace
   * std, also for an unqualified endl. Each converted value must have a type its conversion accepts
   * (SEM018), e.g. %d an int, %f a double; cout cannot print a void value.
   */
  private checkOutput(node: OutputNode): void {
    this.requireIo(node.form, node.line, node.column);
    for (const endl of node.endls) {
      this.requireStd(endl.form, endl.line, endl.column);
    }
    let position = 0;
    for (const item of node.items) {
      if (item.kind !== "OutputValue") continue;
      position++;
      const type = this.checkExpression(item.value);
      if (item.conversion !== null) {
        this.checkFormat("printf", item.conversion, type, position, item.value);
      } else if (type === "void") {
        const message = `${node.form} cannot print a value of type 'void' (item ${position})`;
        this.error(SEM_FORMAT_MISMATCH, message, item.line, item.column);
      }
    }
  }

  /**
   * scanf (C) / cin (C++): needs its header (SEM017). Each target must be a
   * variable or element; with scanf its type must match the conversion
   * exactly (SEM018): %d int, %f float, %lf double, %c char. cin reads the
   * target's own type. The targets count as assigned.
   */
  private checkInput(node: InputNode): void {
    this.requireIo(node.form, node.line, node.column);
    node.targets.forEach((item, index) => {
      const type = this.checkStoreTarget(item.target);
      this.markAssigned(item.target);
      if (item.conversion !== null) {
        this.checkFormat("scanf", item.conversion, type, index + 1, item.target);
      }
    });
  }

  /** SEM018 if `conversion` does not accept a value of `type`. */
  private checkFormat(
    use: FormatUse,
    conversion: FormatConversion,
    type: ExpressionType,
    position: number,
    at: { line: number; column: number },
  ): void {
    if (type === "error" || formatAccepts(use, conversion.specifier, type)) return;
    const expected = formatExpectation(use, conversion);
    const message = `${use} conversion ${expected} but argument ${position} has type '${this.show(type)}'`;
    this.error(SEM_FORMAT_MISMATCH, message, at.line, at.column);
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

  /**
   * A function body is checked in ONE new scope holding the parameters and
   * the body's statements (so a local may not redeclare a parameter).
   * Afterwards: SEM013 if a non-void function can reach its end.
   */
  private checkFunction(node: FunctionDeclNode): void {
    const outerLoopDepth = this.loopDepth;
    this.currentFunction = node;
    this.scanners = new Set();
    this.loopDepth = 0;
    if (node.returnType === "bool") this.requireBool("bool", node.line, node.column);
    this.table.enterFunctionScope(node.line, node.name);
    for (const param of node.params) {
      this.declareVariable(param.name, param.paramType, param.line, param.column, {
        isParameter: true,
      });
    }
    node.body.statements.forEach((statement) => this.checkStatement(statement));
    this.table.exitScope(node.endLine);
    const returnsZero = this.rules.implicitMainReturn && node.name === "main";
    if (node.returnType !== "void" && !returnsZero && canCompleteNormally(node.body)) {
      const message = `Function '${node.name}' must return a value of type '${this.show(node.returnType)}' on every path, but can reach its end without 'return'`;
      this.error(SEM_MISSING_RETURN, message, node.line, node.column);
    }
    this.currentFunction = null;
    this.loopDepth = outerLoopDepth;
  }

  /** `return e;` / `return;` must match the enclosing function (SEM012). */
  private checkReturn(node: ReturnNode): void {
    const valueType = node.value === null ? null : this.checkExpression(node.value);
    const fn = this.currentFunction;
    const { line, column } = node;
    if (fn === null) {
      this.error(SEM_INVALID_RETURN, "'return' is only allowed inside a function", line, column);
    } else if (fn.returnType === "void") {
      if (valueType !== null) {
        const message = `Function '${fn.name}' returns void, so 'return' cannot have a value`;
        this.error(SEM_INVALID_RETURN, message, line, column);
      }
    } else if (valueType === null) {
      const message = `Function '${fn.name}' must return a value of type '${this.show(fn.returnType)}'`;
      this.error(SEM_INVALID_RETURN, message, line, column);
    } else {
      this.checkReturnValue(fn, valueType, line, column);
    }
  }

  /** The returned value must convert to the return type (SEM012, or SEMW04 for narrowing). */
  private checkReturnValue(
    fn: FunctionDeclNode,
    valueType: ExpressionType,
    line: number,
    column: number,
  ): void {
    if (fn.returnType === "void") return;
    const outcome = conversion(fn.returnType, valueType, this.rules);
    if (outcome === "error") {
      const message = `Function '${fn.name}' must return '${this.show(fn.returnType)}' but this returns '${this.show(valueType)}'`;
      this.error(SEM_INVALID_RETURN, message, line, column);
    } else if (outcome === "narrowing") {
      const message = `Implicit conversion from '${valueType}' to '${fn.returnType}' in the return value of '${fn.name}' drops the fractional part`;
      this.warning(SEMW_NARROWING, message, line, column);
    }
  }

  /**
   * `type name[size] (= { v0, v1, ... })?`
   * The size must be positive and the list no longer than the size (SEM014);
   * each value must fit the element type (SEM005).
   */
  private checkArrayDeclaration(node: ArrayDeclNode): void {
    const valueTypes = (node.initializer ?? []).map((value) => this.checkExpression(value));
    const entry = this.declareVariable(node.name, node.elementType, node.line, node.column, {
      arraySize: node.size,
    });
    if (node.size <= 0) {
      const message = `Array '${node.name}' must have a positive size, not ${node.size}`;
      this.error(SEM_INVALID_ARRAY_USE, message, node.line, node.column);
    } else if (valueTypes.length > node.size) {
      const message = `Array '${node.name}' has size ${node.size} but ${valueTypes.length} initial values`;
      this.error(SEM_INVALID_ARRAY_USE, message, node.line, node.column);
    }
    valueTypes.forEach((type, index) =>
      this.checkStore(node.elementType, type, `${node.name}[${index}]`, node.line, node.column),
    );
    if (entry !== null) this.assigned.add(entry); // elements are never "used before assignment"
  }

  /** `expression;`: warn (SEMW05) if it has no effect, e.g. `x + 1;`. */
  private checkExpressionStatement(node: ExprStmtNode): void {
    this.checkExpression(node.expression);
    const kind = node.expression.kind;
    if (
      kind !== "AssignExpr" &&
      kind !== "UpdateExpr" &&
      kind !== "Call" &&
      kind !== "ScannerRead"
    ) {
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
    const options = node.isFinal === true ? { isFinal: true } : {};
    const entry = this.declareVariable(node.name, node.varType, node.line, node.column, options);
    if (initType !== null) {
      this.checkStore(node.varType, initType, node.name, node.line, node.column);
      if (entry !== null) this.assigned.add(entry);
    }
  }

  /**
   * Declares a variable, array or parameter in the current scope: SEM002 if
   * the name already exists in this scope, SEMW01 if it shadows an outer one.
   * Returns the new entry, or null after SEM002. Parameters count as assigned.
   */
  private declareVariable(
    name: string,
    type: TypeName,
    line: number,
    column: number,
    options: DeclareOptions = {},
  ): SymbolEntry | null {
    if (type === "bool") this.requireBool("bool", line, column);
    const result = this.table.declare(name, type, line, column, options);
    if (!result.ok) {
      this.error(
        SEM_REDECLARATION,
        `Variable '${name}' is already declared in this scope (first declared at line ${result.existing.lineDeclared})`,
        line,
        column,
      );
      return null;
    }
    if (result.shadowed !== null) {
      this.warning(
        SEMW_SHADOWING,
        `Variable '${name}' shadows the variable declared at line ${result.shadowed.lineDeclared} in scope #${result.shadowed.scopeId}`,
        line,
        column,
      );
    }
    if (options.isParameter === true) this.assigned.add(result.entry);
    return result.entry;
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
    if (entry === null || this.isWholeArray(entry, node.line, node.column)) {
      return; // already reported
    }
    this.checkNotFinal(entry, node.line, node.column);
    this.checkStore(entry.type, valueType, node.name, node.line, node.column);
    this.assigned.add(entry);
  }

  /** SEM020 (Java) if a final variable is written after its declaration. */
  private checkNotFinal(entry: SymbolEntry, line: number, column: number): void {
    if (entry.isFinal !== true) return;
    const message = `Cannot assign a value to final variable '${entry.name}'`;
    this.error(SEM_FINAL_ASSIGNMENT, message, line, column);
  }

  /** SEM014 if `entry` is an array used as a whole (`a = ...`, `a + 1`, `f(a)`). */
  private isWholeArray(entry: SymbolEntry, line: number, column: number): boolean {
    if (entry.arraySize === undefined) return false;
    const message = `Array '${entry.name}' cannot be used as a whole; use one element, e.g. ${entry.name}[0]`;
    this.error(SEM_INVALID_ARRAY_USE, message, line, column);
    return true;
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
        this.requireBool(String(node.value), node.line, node.column);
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
      case "Index":
        return this.checkIndex(node);
      case "Call":
        return this.checkCall(node);
      case "ScannerRead":
        return this.checkScannerRead(node);
      case "ArrayLength":
        return this.checkArrayLength(node);
    }
  }

  /**
   * `sc.nextInt()` (Java): `sc` must be a Scanner declared earlier in this
   * method (SEM001), or it is not a Scanner (SEM004). The type is the
   * method's type, e.g. int for nextInt.
   */
  private checkScannerRead(node: ScannerReadNode): ExpressionType {
    const type = SCANNER_METHODS[node.method];
    if (this.scanners.has(node.scanner)) return type;
    if (this.table.lookup(node.scanner) !== null) {
      const message = `'${node.scanner}' is not a Scanner, so it has no method ${node.method}()`;
      this.error(SEM_TYPE_MISMATCH, message, node.line, node.column);
      return "error";
    }
    const message = `Scanner '${node.scanner}' is used but never declared`;
    this.error(SEM_UNDECLARED, message, node.line, node.column);
    return "error";
  }

  /** `a.length` (Java): `a` must be an array (SEM014). The type is int. */
  private checkArrayLength(node: ArrayLengthNode): ExpressionType {
    const entry = this.resolve(node.array.name, node.line, node.column);
    if (entry === null) return "error";
    if (entry.arraySize === undefined) {
      const message = `'${entry.name}' is not an array, so it has no length`;
      this.error(SEM_INVALID_ARRAY_USE, message, node.line, node.column);
      return "error";
    }
    return "int";
  }

  /**
   * `a[i]`: a must be an array (SEM014), i an integer (SEM015), and a
   * literal i must be inside 0 .. size-1 (SEM016). The type is the element type.
   */
  private checkIndex(node: IndexNode): TargetType {
    const entry = this.resolve(node.array.name, node.line, node.column);
    const indexType = this.checkExpression(node.index);
    if (indexType !== "error" && !isIntegral(indexType, this.rules)) {
      const message = `Array index must be an integer but found '${this.show(indexType)}'`;
      this.error(SEM_NON_INTEGER_INDEX, message, node.index.line, node.index.column);
    }
    if (entry === null) return "error";
    if (entry.arraySize === undefined) {
      const message = `'${entry.name}' is not an array and cannot be indexed`;
      this.error(SEM_INVALID_ARRAY_USE, message, node.line, node.column);
      return "error";
    }
    this.checkConstantIndex(node, entry.arraySize);
    return entry.type;
  }

  /** SEM016 for a literal index such as a[5] or a[-1] outside 0 .. size-1. */
  private checkConstantIndex(node: IndexNode, size: number): void {
    const index = constantInt(node.index);
    if (index !== null && (index < 0 || index >= size)) {
      const message = `Index ${index} is out of bounds for array '${node.array.name}' of size ${size} (valid: 0 to ${size - 1})`;
      this.error(SEM_INDEX_OUT_OF_BOUNDS, message, node.index.line, node.index.column);
    }
  }

  /**
   * `f(a1, ..., an)`: f must be a defined function (SEM009) with n
   * parameters (SEM010), and each argument must fit its parameter (SEM011).
   * The type is f's return type (possibly "void").
   */
  private checkCall(node: CallNode): ExpressionType {
    const fn = this.functions.lookup(node.callee);
    if (fn === null) {
      node.args.forEach((arg) => this.checkArgument(arg));
      const isVariable = this.table.lookup(node.callee) !== null;
      const message = isVariable
        ? `'${node.callee}' is a variable, not a function`
        : `Function '${node.callee}' is not defined`;
      this.error(SEM_UNDEFINED_FUNCTION, message, node.line, node.column);
      return "error";
    }
    if (node.args.length !== fn.params.length) {
      node.args.forEach((arg) => this.checkArgument(arg));
      const message = `Function '${fn.name}' expects ${fn.params.length} argument(s) but the call passes ${node.args.length}`;
      this.error(SEM_ARGUMENT_COUNT, message, node.line, node.column);
      return fn.returnType;
    }
    node.args.forEach((arg, index) => this.checkArgumentType(fn, index, arg));
    return fn.returnType;
  }

  /** An argument expression; a whole array is not allowed (SEM014). */
  private checkArgument(arg: ExpressionNode): ExpressionType {
    if (arg.kind === "Identifier") {
      const entry = this.table.lookup(arg.name);
      if (entry !== null && this.isWholeArray(entry, arg.line, arg.column)) return "error";
    }
    return this.checkExpression(arg);
  }

  /** Argument `index` of a call to `fn` must convert to the parameter type (SEM011 / SEMW04). */
  private checkArgumentType(fn: FunctionEntry, index: number, arg: ExpressionNode): void {
    const argType = this.checkArgument(arg);
    const param = fn.params[index];
    const outcome = conversion(param.type, argType, this.rules);
    if (outcome === "error") {
      const message = `Argument ${index + 1} of '${fn.name}' must be '${this.show(param.type)}' (parameter '${param.name}') but found '${this.show(argType)}'`;
      this.error(SEM_ARGUMENT_TYPE, message, arg.line, arg.column);
    } else if (outcome === "narrowing") {
      const message = `Implicit conversion from '${argType}' to '${param.type}' for argument ${index + 1} of '${fn.name}' drops the fractional part`;
      this.warning(SEMW_NARROWING, message, arg.line, arg.column);
    }
  }

  /** A variable use: it must be visible; warn (once) if it has no value yet (SEMW02). */
  private checkIdentifier(node: IdentifierNode): TargetType {
    const entry = this.resolve(node.name, node.line, node.column);
    if (entry === null || this.isWholeArray(entry, node.line, node.column)) {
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
    left: ValueType,
    right: ValueType,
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
      const targetType = this.checkStoreTarget(target);
      const valueType = this.checkExpression(node.value);
      if (targetType === "error") return "error";
      this.checkStore(targetType, valueType, targetName(target), node.line, node.column);
      this.markAssigned(target);
      return targetType;
    }
    const targetType = this.checkReadTarget(target); // reads x first
    const valueType = this.checkExpression(node.value);
    if (targetType === "error" || valueType === "error") return targetType;
    const operator = COMPOUND_OPERATORS[node.operator];
    if (binaryResultType(operator, targetType, valueType, this.rules) === null) {
      this.reportOperatorMismatch(node.operator, targetType, valueType, node.line, node.column);
    }
    this.markAssigned(target);
    return targetType;
  }

  /** `++x`, `x--`, `a[i]++`, ...: the target must be a number (SEM004). */
  private checkUpdate(node: UpdateExprNode): ExpressionType {
    const type = this.checkReadTarget(node.target);
    if (type === "error") return "error";
    if (!canIncrement(type)) {
      const message = `Operator '${node.operator}' cannot be applied to '${this.show(type)}'`;
      this.error(SEM_TYPE_MISMATCH, message, node.line, node.column);
    }
    this.markAssigned(node.target);
    return type;
  }

  /** Type of a target that is READ first (`x += 1`, `x++`): a variable use or an element. */
  private checkReadTarget(target: AssignTarget): TargetType {
    return target.kind === "Index" ? this.checkIndex(target) : this.checkIdentifier(target);
  }

  /** Type of a target that is only WRITTEN (`x = e`): no "used before assignment" warning. */
  private checkStoreTarget(target: AssignTarget): TargetType {
    if (target.kind === "Index") return this.checkIndex(target);
    const entry = this.resolve(target.name, target.line, target.column);
    if (entry === null || this.isWholeArray(entry, target.line, target.column)) return "error";
    return entry.type;
  }

  /**
   * Records that a variable now has a value (array elements are not
   * tracked), and reports a write to a final variable (SEM020).
   */
  private markAssigned(target: AssignTarget): void {
    if (target.kind === "Index") return;
    const entry = this.table.lookup(target.name);
    if (entry === null) return;
    this.checkNotFinal(entry, target.line, target.column);
    this.assigned.add(entry);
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

/** The name of an assignment target in messages: `x` or `a[...]`. */
function targetName(target: AssignTarget): string {
  return target.kind === "Identifier" ? target.name : `${target.array.name}[...]`;
}

/** The value of an integer literal, or of `-` applied to one; null otherwise. */
function constantInt(node: ExpressionNode): number | null {
  if (node.kind === "IntLiteral") return node.value;
  if (node.kind === "UnaryOp" && node.operator === "-" && node.operand.kind === "IntLiteral") {
    return -node.operand.value;
  }
  return null;
}
