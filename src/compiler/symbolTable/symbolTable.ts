/**
 * Phase 4: Symbol Table.
 *
 * Records every declared variable with its type and the scope it belongs to.
 *
 * Two structures are kept:
 *   1. a scope STACK: the scopes that are open right now, innermost on top.
 *      Lookups walk this stack from the top (inner) to the bottom (global).
 *   2. a scope HISTORY (`allScopes`): every scope ever created, including
 *      closed ones. Closed scopes are never used for normal lookups, but they
 *      let the analyzer explain "declared in a block that has ended" (SEM003)
 *      and let the UI show the full table after analysis.
 *
 * Scope numbering: the global scope is #0 at nesting level 0. Each `{ }` block
 * opens the next scope id (#1, #2, ...) at level = current depth.
 *
 * Functions (C, C++, Java): a function opens ONE scope that holds its
 * parameters and the top-level statements of its body. A function scope is a
 * lookup boundary: code inside a function cannot see variables declared
 * outside it (global variables are not supported).
 */
import type { TypeName } from "../ast/astTypes";

/** One declared variable. */
export interface SymbolEntry {
  name: string;
  type: TypeName;
  scopeId: number;
  nestingLevel: number;
  lineDeclared: number;
  columnDeclared: number;
  /** Id of the enclosing scope of the declaring scope (null for the global scope). */
  parentScopeId: number | null;
  /** Number of elements, for an array (C, C++, Java). Absent for plain variables. */
  arraySize?: number;
  /** True for a function parameter (C, C++, Java). Absent otherwise. */
  isParameter?: boolean;
  /** True for a Java `final` variable (it cannot be assigned again). Absent otherwise. */
  isFinal?: boolean;
}

/** Extra facts about a declaration that only arrays, parameters and final variables have. */
export interface DeclareOptions {
  arraySize?: number;
  isParameter?: boolean;
  isFinal?: boolean;
}

/** One scope (global or block). */
interface Scope {
  id: number;
  parentId: number | null;
  level: number;
  openLine: number;
  /** Line of the closing '}', or null while the scope is still open. */
  closeLine: number | null;
  /** Variables of this scope, in declaration order (a Map keeps insertion order). */
  entries: Map<string, SymbolEntry>;
  /** Set for the scope of a function (its parameters and body). */
  functionName?: string;
}

/** Plain-data copy of one scope, for the UI and the CLI. */
export interface ScopeSnapshot {
  id: number;
  parentId: number | null;
  level: number;
  openLine: number;
  closeLine: number | null;
  entries: SymbolEntry[];
  /** Set for the scope of a function (C, C++, Java). */
  functionName?: string;
}

/** Plain-data copy of the whole table: every scope ever created, ordered by id. */
export interface SymbolTableSnapshot {
  scopes: ScopeSnapshot[];
}

/**
 * Result of `declare`. On success, `shadowed` is the outer variable with the
 * same name that is now hidden (null if none), so the analyzer can warn.
 */
export type DeclareResult =
  | { ok: true; entry: SymbolEntry; shadowed: SymbolEntry | null }
  | { ok: false; existing: SymbolEntry };

export class SymbolTable {
  /** Every scope ever created, indexed by id. */
  private readonly allScopes: Scope[] = [];
  /** Currently open scopes; the last element is the innermost (current) scope. */
  private readonly stack: Scope[] = [];

  /** Creates the table with the global scope #0 (level 0) already open. */
  constructor() {
    this.openNewScope(1);
  }

  /** The innermost open scope. */
  private currentScope(): Scope {
    return this.stack[this.stack.length - 1];
  }

  private openNewScope(line: number): Scope {
    const parent = this.stack.length === 0 ? null : this.currentScope();
    const scope: Scope = {
      id: this.allScopes.length,
      parentId: parent === null ? null : parent.id,
      level: this.stack.length,
      openLine: line,
      closeLine: null,
      entries: new Map(),
    };
    this.allScopes.push(scope);
    this.stack.push(scope);
    return scope;
  }

  /** Id of the innermost open scope. */
  currentScopeId(): number {
    return this.currentScope().id;
  }

  /** Nesting level of the innermost open scope (0 = global). */
  currentLevel(): number {
    return this.currentScope().level;
  }

  /** Opens a new block scope (called at '{'). Returns its id. */
  enterScope(line: number): number {
    return this.openNewScope(line).id;
  }

  /**
   * Opens the scope of function `name` (its parameters and body). Lookups
   * from inside stop at this scope. Close it with `exitScope`.
   */
  enterFunctionScope(line: number, name: string): number {
    const scope = this.openNewScope(line);
    scope.functionName = name;
    return scope.id;
  }

  /**
   * Closes the innermost block scope (called at '}'). Its variables become
   * invisible to `lookup`, but stay in the history for display and for
   * `findInClosedScopes`. The global scope can never be closed.
   */
  exitScope(line: number): void {
    if (this.stack.length <= 1) {
      throw new Error("Internal error: cannot exit the global scope");
    }
    const scope = this.currentScope();
    scope.closeLine = line;
    this.stack.pop();
  }

  /**
   * Declares a variable in the CURRENT scope.
   * Rule: a name may be declared only once per scope (SEM002), but an inner
   * scope may reuse an outer name (shadowing).
   */
  declare(
    name: string,
    type: TypeName,
    line: number,
    column: number,
    options: DeclareOptions = {},
  ): DeclareResult {
    const existing = this.lookupCurrentScope(name);
    if (existing !== null) {
      return { ok: false, existing };
    }
    const shadowed = this.lookup(name); // an outer variable with the same name, if any
    const scope = this.currentScope();
    const entry: SymbolEntry = {
      name,
      type,
      scopeId: scope.id,
      nestingLevel: scope.level,
      lineDeclared: line,
      columnDeclared: column,
      parentScopeId: scope.parentId,
      ...options,
    };
    scope.entries.set(name, entry);
    return { ok: true, entry, shadowed };
  }

  /**
   * Finds the variable a name refers to: search the open scopes from the
   * innermost to the global scope and return the FIRST match (so an inner
   * declaration hides an outer one). Returns null if the name is not visible.
   * The search stops at the innermost function scope (no global variables).
   */
  lookup(name: string): SymbolEntry | null {
    for (let index = this.stack.length - 1; index >= 0; index--) {
      const scope = this.stack[index];
      const entry = scope.entries.get(name);
      if (entry !== undefined) {
        return entry;
      }
      if (scope.functionName !== undefined) {
        return null;
      }
    }
    return null;
  }

  /** Looks only in the innermost scope (used to detect redeclaration). */
  lookupCurrentScope(name: string): SymbolEntry | null {
    return this.currentScope().entries.get(name) ?? null;
  }

  /**
   * Searches scopes that have already CLOSED for a variable with this name.
   * If `lookup` fails but this succeeds, the variable exists but is out of
   * scope here: a scope violation (SEM003) rather than an undeclared variable
   * (SEM001). Returns the most recently declared match, or null.
   */
  findInClosedScopes(name: string): SymbolEntry | null {
    for (let index = this.allScopes.length - 1; index >= 0; index--) {
      const scope = this.allScopes[index];
      const isClosed = scope.closeLine !== null;
      const entry = scope.entries.get(name);
      if (isClosed && entry !== undefined) {
        return entry;
      }
    }
    return null;
  }

  /** Returns a plain-data copy of every scope (open and closed), ordered by id. */
  snapshot(): SymbolTableSnapshot {
    return {
      scopes: this.allScopes.map((scope) => ({
        id: scope.id,
        parentId: scope.parentId,
        level: scope.level,
        openLine: scope.openLine,
        closeLine: scope.closeLine,
        entries: [...scope.entries.values()].map((entry) => ({ ...entry })),
        ...(scope.functionName === undefined ? {} : { functionName: scope.functionName }),
      })),
    };
  }
}

/** All entries of a snapshot in one flat list (scope order, then declaration order). */
export function allSymbolEntries(snapshot: SymbolTableSnapshot): SymbolEntry[] {
  return snapshot.scopes.flatMap((scope) => scope.entries);
}
