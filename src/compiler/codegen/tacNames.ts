/**
 * Chooses the TAC name of each source variable.
 *
 * TAC has no scopes, so two different variables with the same source name
 * would clash. Rule:
 *   - a variable that does NOT shadow anything keeps its source name (`x`);
 *   - a variable that SHADOWS a visible outer variable is renamed with the id
 *     of the scope that declares it: `x` in block scope #1 becomes `x_1`.
 *
 * Scope ids are counted exactly like the symbol table counts them: global = 0,
 * then 1, 2, 3, ... for each block in source order. So `x_1` matches the
 * "Scope ID" column the UI shows for that variable.
 *
 * If the new name is already used by a source variable (someone really wrote
 * `int x_1;`), a counter is appended: `x_1_2`, `x_1_3`, ...
 */
import type { StatementNode } from "../ast/astTypes";

interface NameScope {
  id: number;
  /** Source name -> TAC name, for variables declared in this scope. */
  names: Map<string, string>;
  /** True for a function scope: lookups stop here (no global variables). */
  isFunction: boolean;
}

export class TacNameScopes {
  private readonly stack: NameScope[] = [{ id: 0, names: new Map(), isFunction: false }];
  private blockCount = 0;
  /** Every name a TAC variable already uses, plus every name declared in the source. */
  private readonly takenNames: Set<string>;

  constructor(sourceNames: ReadonlySet<string>) {
    this.takenNames = new Set(sourceNames);
  }

  /** Called at the start of a Block, and of a `for` whose init declares variables. */
  enterBlock(): void {
    this.blockCount++;
    this.stack.push({ id: this.blockCount, names: new Map(), isFunction: false });
  }

  /**
   * Called at the start of a function (C, C++, Java), like the symbol table's
   * function scope: its names never shadow names outside the function.
   * Close it with `exitBlock`.
   */
  enterFunction(): void {
    this.blockCount++;
    this.stack.push({ id: this.blockCount, names: new Map(), isFunction: true });
  }

  /** Called at the end of a Block. */
  exitBlock(): void {
    this.stack.pop();
  }

  /**
   * Registers a declaration in the current scope and returns its TAC name.
   * Must be called AFTER the initializer is generated, because the
   * initializer still refers to the outer variable (`int x = x + 1;`).
   */
  declare(name: string): string {
    const current = this.stack[this.stack.length - 1];
    const shadowsOuter = this.resolve(name) !== null;
    let tacName = name;
    if (shadowsOuter) {
      const base = `${name}_${current.id}`;
      tacName = base;
      for (let counter = 2; this.takenNames.has(tacName); counter++) {
        tacName = `${base}_${counter}`;
      }
    }
    this.takenNames.add(tacName);
    current.names.set(name, tacName);
    return tacName;
  }

  /** TAC name of a visible variable (innermost scope first), or null if none. */
  resolve(name: string): string | null {
    for (let index = this.stack.length - 1; index >= 0; index--) {
      const scope = this.stack[index];
      const tacName = scope.names.get(name);
      if (tacName !== undefined) {
        return tacName;
      }
      if (scope.isFunction) {
        return null;
      }
    }
    return null;
  }

  /** Like `resolve`, but falls back to the source name (only reached for invalid programs). */
  nameOf(name: string): string {
    return this.resolve(name) ?? name;
  }
}

/** Collects every variable name declared anywhere in the given statements. */
export function collectDeclaredNames(statements: readonly StatementNode[]): Set<string> {
  const names = new Set<string>();
  const visit = (node: StatementNode): void => {
    switch (node.kind) {
      case "VarDecl":
      case "ArrayDecl":
        names.add(node.name);
        return;
      case "FunctionDecl":
        node.params.forEach((param) => names.add(param.name));
        node.body.statements.forEach(visit);
        return;
      case "ClassDecl":
        node.methods.forEach(visit);
        return;
      case "Block":
        node.statements.forEach(visit);
        return;
      case "If":
        visit(node.thenBranch);
        if (node.elseBranch !== null) visit(node.elseBranch);
        return;
      case "While":
      case "DoWhile":
        visit(node.body);
        return;
      case "DeclList":
        node.declarations.forEach(visit);
        return;
      case "For":
        if (node.init !== null) visit(node.init);
        visit(node.body);
        return;
      case "Assign":
      case "Print":
      case "ExprStmt":
      case "Break":
      case "Continue":
      case "Return":
      case "Include":
      case "Using":
      case "Output":
      case "Input":
      case "Import":
      case "ScannerDecl":
        return;
    }
  };
  statements.forEach(visit);
  return names;
}
