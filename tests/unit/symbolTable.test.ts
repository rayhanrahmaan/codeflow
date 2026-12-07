/**
 * Phase 4 tests: the symbol table (scope stack + scope history).
 */
import { describe, expect, it } from "vitest";
import { allSymbolEntries, SymbolTable } from "../../src/compiler/symbolTable/symbolTable";

describe("symbol table", () => {
  it("starts with the global scope #0 at level 0", () => {
    const table = new SymbolTable();
    expect(table.currentScopeId()).toBe(0);
    expect(table.currentLevel()).toBe(0);
    expect(table.snapshot()).toEqual({
      scopes: [{ id: 0, parentId: null, level: 0, openLine: 1, closeLine: null, entries: [] }],
    });
  });

  it("declares and looks up a variable", () => {
    const table = new SymbolTable();
    const result = table.declare("x", "int", 1, 5);
    expect(result).toEqual({
      ok: true,
      shadowed: null,
      entry: {
        name: "x",
        type: "int",
        scopeId: 0,
        nestingLevel: 0,
        lineDeclared: 1,
        columnDeclared: 5,
        parentScopeId: null,
      },
    });
    expect(table.lookup("x")).toMatchObject({ name: "x", type: "int" });
    expect(table.lookup("y")).toBeNull();
  });

  it("rejects redeclaration in the same scope and reports the existing entry", () => {
    const table = new SymbolTable();
    table.declare("x", "int", 2, 1);
    const second = table.declare("x", "float", 5, 1);
    expect(second).toMatchObject({
      ok: false,
      existing: { name: "x", type: "int", lineDeclared: 2 },
    });
    expect(table.lookup("x")?.type).toBe("int"); // the first declaration is kept
  });

  it("allows shadowing in an inner scope and reports what was shadowed", () => {
    const table = new SymbolTable();
    table.declare("x", "int", 1, 1);
    table.enterScope(2);
    const inner = table.declare("x", "bool", 3, 3);
    expect(inner.ok).toBe(true);
    expect(inner.ok && inner.shadowed).toMatchObject({ scopeId: 0, type: "int" });
    expect(table.lookup("x")).toMatchObject({ scopeId: 1, type: "bool" }); // inner wins
    table.exitScope(4);
    expect(table.lookup("x")).toMatchObject({ scopeId: 0, type: "int" }); // outer visible again
  });

  it("inner variables are visible from nested scopes but not after their scope closes", () => {
    const table = new SymbolTable();
    table.enterScope(1);
    table.declare("temp", "int", 2, 5);
    table.enterScope(3);
    expect(table.lookup("temp")).not.toBeNull(); // visible in a nested block
    table.exitScope(4);
    table.exitScope(5);
    expect(table.lookup("temp")).toBeNull(); // invisible after '}'
  });

  it("lookupCurrentScope only checks the innermost scope", () => {
    const table = new SymbolTable();
    table.declare("g", "int", 1, 1);
    table.enterScope(2);
    expect(table.lookupCurrentScope("g")).toBeNull();
    expect(table.lookup("g")).not.toBeNull();
  });

  it("findInClosedScopes distinguishes a scope violation from an undeclared name", () => {
    const table = new SymbolTable();
    table.enterScope(8);
    table.declare("temp", "int", 9, 5);
    expect(table.findInClosedScopes("temp")).toBeNull(); // scope still open
    table.exitScope(10);
    expect(table.findInClosedScopes("temp")).toMatchObject({ scopeId: 1, lineDeclared: 9 });
    expect(table.findInClosedScopes("neverDeclared")).toBeNull();
  });

  it("findInClosedScopes returns the most recent closed declaration", () => {
    const table = new SymbolTable();
    table.enterScope(1);
    table.declare("t", "int", 1, 3);
    table.exitScope(1);
    table.enterScope(2);
    table.declare("t", "float", 2, 3);
    table.exitScope(2);
    expect(table.findInClosedScopes("t")).toMatchObject({ scopeId: 2, type: "float" });
  });

  it("gives correct scope ids, levels and parents for 3-level nesting and sibling blocks", () => {
    const table = new SymbolTable();
    table.declare("a", "int", 1, 1); //         scope 0, level 0
    expect(table.enterScope(2)).toBe(1); //      scope 1, level 1
    table.declare("b", "int", 3, 1);
    expect(table.enterScope(4)).toBe(2); //      scope 2, level 2
    table.declare("c", "int", 5, 1);
    expect(table.enterScope(6)).toBe(3); //      scope 3, level 3
    table.declare("d", "int", 7, 1);
    expect(table.currentLevel()).toBe(3);
    table.exitScope(8);
    table.exitScope(9);
    table.exitScope(10);
    expect(table.enterScope(11)).toBe(4); //     sibling block: new id 4, level 1
    table.declare("e", "bool", 12, 1);
    table.exitScope(13);

    const { scopes } = table.snapshot();
    expect(scopes.map((s) => [s.id, s.parentId, s.level, s.openLine, s.closeLine])).toEqual([
      [0, null, 0, 1, null],
      [1, 0, 1, 2, 10],
      [2, 1, 2, 4, 9],
      [3, 2, 3, 6, 8],
      [4, 0, 1, 11, 13],
    ]);
    expect(
      allSymbolEntries(table.snapshot()).map(
        (e) => `${e.name}:${e.scopeId}:${e.nestingLevel}:${e.parentScopeId}`,
      ),
    ).toEqual(["a:0:0:null", "b:1:1:0", "c:2:2:1", "d:3:3:2", "e:4:1:0"]);
  });

  it("keeps entries in declaration order", () => {
    const table = new SymbolTable();
    for (const name of ["zeta", "alpha", "mid"]) table.declare(name, "int", 1, 1);
    expect(table.snapshot().scopes[0].entries.map((e) => e.name)).toEqual(["zeta", "alpha", "mid"]);
  });

  it("the snapshot is a copy: later changes do not affect it", () => {
    const table = new SymbolTable();
    const before = table.snapshot();
    table.declare("x", "int", 1, 1);
    table.enterScope(2);
    expect(before.scopes).toHaveLength(1);
    expect(before.scopes[0].entries).toEqual([]);
  });

  it("refuses to exit the global scope (internal misuse)", () => {
    expect(() => new SymbolTable().exitScope(1)).toThrow("cannot exit the global scope");
  });
});
