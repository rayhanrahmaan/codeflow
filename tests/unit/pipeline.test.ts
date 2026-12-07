/**
 * Pipeline tests: compile() runs all six phases with the right policy, and
 * every program in tests/programs/ produces exactly its golden report.
 *
 * To regenerate the golden files after an INTENDED output change:
 *   npm run golden      (then review the diff before committing)
 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { allErrors, compile } from "../../src/compiler/pipeline";
import { formatReport } from "../../src/compiler/report";

const programsDirectory = fileURLToPath(new URL("../programs/", import.meta.url));
const programNames = readdirSync(programsDirectory).filter((name) => name.endsWith(".mini"));

/** Reads a file with Windows line endings normalized, so git's autocrlf cannot break tests. */
function readNormalized(path: string): string {
  return readFileSync(path, "utf8").replace(/\r\n/g, "\n");
}

describe("golden test programs", () => {
  it("there are golden programs for every category", () => {
    const prefixes = new Set(programNames.map((name) => name.split("_")[0]));
    expect([...prefixes].sort()).toEqual(["lex", "sem", "syn", "valid"]);
    expect(programNames.length).toBeGreaterThanOrEqual(19);
  });

  it.each(programNames)("%s matches its .expected.txt report", (name) => {
    const source = readNormalized(join(programsDirectory, name));
    const expected = readNormalized(
      join(programsDirectory, name.replace(/\.mini$/, ".expected.txt")),
    );
    expect(formatReport(compile(source))).toBe(expected);
  });

  it.each(programNames)("%s fails only in the phase its name promises", (name) => {
    const result = compile(readNormalized(join(programsDirectory, name)));
    const category = name.split("_")[0];
    switch (category) {
      case "valid":
        expect(allErrors(result)).toEqual([]);
        expect(result.tac).not.toBeNull();
        break;
      case "lex":
        expect(result.lexicalErrors.length).toBeGreaterThan(0);
        expect(result.tac).toBeNull();
        break;
      case "syn":
        expect(result.lexicalErrors).toEqual([]);
        expect(result.syntaxErrors.length).toBeGreaterThan(0);
        expect(result.semanticErrors).toEqual([]);
        break;
      case "sem":
        expect(result.lexicalErrors).toEqual([]);
        expect(result.syntaxErrors).toEqual([]);
        expect(result.semanticErrors.length).toBeGreaterThan(0);
        break;
      default:
        throw new Error(`Unknown program category in ${name}`);
    }
  });
});

describe("compile(): pipeline policy", () => {
  it("a valid program succeeds in all six phases", () => {
    const result = compile("int a = 1; print a + 2;");
    expect(result.phaseStatus).toEqual({
      1: "success",
      2: "success",
      3: "success",
      4: "success",
      5: "success",
      6: "success",
    });
    expect(result.tac).toHaveLength(3);
    expect(result.tacSkippedReason).toBeUndefined();
  });

  it("an empty program compiles to empty TAC", () => {
    const result = compile("");
    expect(result.tokens.map((t) => t.type)).toEqual(["EOF"]);
    expect(result.tac).toEqual([]);
    expect(result.phaseStatus[6]).toBe("success");
  });

  it("skips TAC when any earlier phase has errors, and says why", () => {
    const result = compile("int a = 1 @ 2;\nprint b;\nint a;");
    expect(result.tac).toBeNull();
    expect(result.phaseStatus[6]).toBe("skipped");
    expect(result.tacSkippedReason).toBe(
      "TAC generation skipped because earlier phases reported 4 errors (1 lexical, 1 syntax, 2 semantic)",
    );
  });

  it("uses the singular for exactly one error", () => {
    expect(compile("print z;").tacSkippedReason).toBe(
      "TAC generation skipped because earlier phases reported 1 error (1 semantic)",
    );
  });

  it("always runs the lexer, parser and semantic analysis, even after errors", () => {
    const result = compile("int x = 5 +;\nprint y;");
    expect(result.syntaxErrors.map((e) => e.code)).toEqual(["SYN004"]);
    expect(result.semanticErrors.map((e) => e.code)).toEqual(["SEM001"]); // y, on the partial AST
    expect(result.phaseStatus).toMatchObject({ 2: "error", 3: "error", 4: "error", 5: "error" });
  });

  it("puts declaration/scope errors on the Symbol Table phase, type errors only on Semantic", () => {
    const typeError = compile("bool b = 1 + true;");
    expect(typeError.phaseStatus[4]).toBe("success");
    expect(typeError.phaseStatus[5]).toBe("error");
    const scopeError = compile("{ int t; } print t;");
    expect(scopeError.phaseStatus[4]).toBe("error");
    expect(scopeError.phaseStatus[5]).toBe("error");
  });

  it("warnings do not block TAC generation", () => {
    const result = compile("int x; print x / 0;");
    expect(result.semanticWarnings.map((w) => w.code)).toEqual(["SEMW02", "SEMW03"]);
    expect(result.tac).not.toBeNull();
  });

  it("fills the checklist and the symbol table", () => {
    const result = compile("int a; { int b; } print c;");
    expect(result.checklist).toHaveLength(7);
    expect(result.checklist[0]).toMatchObject({ code: "SEM001", passed: false, count: 1 });
    expect(result.symbolTable.scopes).toHaveLength(2);
  });

  it("records timings for every phase", () => {
    const { timingsMs } = compile("int a = 1;");
    expect(Object.keys(timingsMs).sort()).toEqual(["lexer", "parser", "semantic", "tac", "total"]);
    for (const value of Object.values(timingsMs)) {
      expect(value).toBeGreaterThanOrEqual(0);
    }
  });

  it("never throws, even on garbage input", () => {
    const garbage = [
      "",
      "}}}}",
      "((((",
      "int int int",
      "@#$%",
      "if else while",
      "/*",
      "x = = = 1;",
    ];
    for (const source of garbage) {
      expect(() => formatReport(compile(source))).not.toThrow();
    }
  });
});
