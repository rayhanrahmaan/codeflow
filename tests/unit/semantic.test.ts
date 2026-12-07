/**
 * Phase 5 tests: semantic analyzer, type rules, and checklist.
 * For EVERY semantic rule there is at least one passing and one failing program.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { tokenize } from "../../src/compiler/lexer/lexer";
import { parse } from "../../src/compiler/parser/parser";
import { analyze, type SemanticResult } from "../../src/compiler/semantic/semanticAnalyzer";
import { buildChecklist } from "../../src/compiler/semantic/checklist";
import {
  binaryResultType,
  isAssignable,
  unaryResultType,
} from "../../src/compiler/semantic/typeRules";
import { formatDiagnostic } from "../../src/compiler/diagnostics/diagnostic";

function analyzeSource(source: string): SemanticResult {
  const parsed = parse(tokenize(source).tokens);
  expect(parsed.errors).toEqual([]); // these tests are about semantics only
  return analyze(parsed.ast);
}

/** Error codes with positions, e.g. "SEM001@3:5". */
function errorsOf(source: string): string[] {
  return analyzeSource(source).errors.map((e) => `${e.code}@${e.line}:${e.column}`);
}

function errorMessages(source: string): string[] {
  return analyzeSource(source).errors.map((e) => e.message);
}

function warningCodes(source: string): string[] {
  return analyzeSource(source).warnings.map((w) => w.code);
}

function readProgram(name: string): string {
  return readFileSync(new URL(`../programs/${name}`, import.meta.url), "utf8");
}

describe("semantic: valid programs", () => {
  it("the manual samples have no errors and no warnings", () => {
    for (const name of ["valid_manual_sample.mini", "valid_manual_tac_example.mini"]) {
      const result = analyzeSource(readProgram(name));
      expect(result.errors).toEqual([]);
      expect(result.warnings).toEqual([]);
    }
  });

  it("fills the symbol table for the manual sample (all globals in scope #0)", () => {
    const { symbolTable } = analyzeSource(readProgram("valid_manual_sample.mini"));
    expect(symbolTable.scopes.map((s) => [s.id, s.level, s.openLine, s.closeLine])).toEqual([
      [0, 0, 1, null],
      [1, 1, 7, 10],
      [2, 1, 11, 13],
      [3, 1, 13, 15],
    ]);
    expect(symbolTable.scopes[0].entries.map((e) => `${e.type} ${e.name}`)).toEqual([
      "int x",
      "int y",
      "bool flag",
    ]);
  });
});

describe("SEM001 undeclared variable", () => {
  it("passes when declared before use", () => {
    expect(errorsOf("int x = 1; print x;")).toEqual([]);
  });

  it("fails on use, assignment target, and use-before-declaration", () => {
    expect(errorsOf("print z;")).toEqual(["SEM001@1:7"]);
    expect(errorsOf("z = 5;")).toEqual(["SEM001@1:1"]);
    expect(errorsOf("print a;\nint a = 1;")).toEqual(["SEM001@1:7"]);
    expect(errorMessages("print z;")).toEqual(["Variable 'z' is used but never declared"]);
  });

  it("an initializer cannot use the variable being declared", () => {
    expect(errorsOf("int x = x + 1;")).toEqual(["SEM001@1:9"]);
  });

  it("does not cascade: one undeclared use in a big expression gives exactly one error", () => {
    expect(errorsOf("int y = (z + 1) * 2 - 3;")).toEqual(["SEM001@1:10"]);
    expect(errorsOf("bool b = z + 1 > 2 && true;")).toEqual(["SEM001@1:10"]);
    expect(errorsOf("int a;\nif (z) { a = -z; }")).toEqual(["SEM001@2:5", "SEM001@2:15"]);
  });
});

describe("SEM002 redeclaration", () => {
  it("passes for different names, and for the same name in a different scope", () => {
    expect(errorsOf("int x; int y;")).toEqual([]);
    expect(errorsOf("int x; { int x; }")).toEqual([]);
    expect(errorsOf("{ int t; } { int t; }")).toEqual([]);
  });

  it("fails for the same name twice in one scope", () => {
    expect(errorsOf("int x;\nfloat x;")).toEqual(["SEM002@2:1"]);
    expect(errorMessages("int x;\nfloat x;")).toEqual([
      "Variable 'x' is already declared in this scope (first declared at line 1)",
    ]);
    expect(errorsOf("{ bool b;\n  bool b; }")).toEqual(["SEM002@2:3"]);
  });
});

describe("SEM003 scope violation", () => {
  it("passes when used inside its block, or in a nested block", () => {
    expect(errorsOf("{ int t = 1; print t; { print t; } }")).toEqual([]);
  });

  it("fails when used after its block has ended", () => {
    const source = "int x = 0;\nwhile (x < 3) {\n  int temp = x;\n  x = x + 1;\n}\nprint temp;";
    expect(errorsOf(source)).toEqual(["SEM003@6:7"]);
    expect(errorMessages(source)).toEqual([
      "Variable 'temp' is not visible here; it was declared at line 3 inside block scope #1, which has ended",
    ]);
  });

  it("assigning to an out-of-scope variable is also a scope violation", () => {
    expect(errorsOf("{ int t; }\n{ { } }\nt = 1;")).toEqual(["SEM003@3:1"]);
  });
});

describe("SEM004 type mismatch in expression", () => {
  it("passes for allowed operand types", () => {
    expect(
      errorsOf(
        "int i = 1 + 2 * 3 % 2; float f = 1 + 2.5; bool b = 1 < 2.5; bool c = true == false; bool d = 1 != 1.0; int n = -i; float m = -f;",
      ),
    ).toEqual([]);
  });

  it("fails for bool in arithmetic", () => {
    expect(errorMessages("int x = true + 1;")).toEqual([
      "Operator '+' cannot be applied to 'bool' and 'int'",
    ]);
    expect(errorsOf("int x = true + 1;")).toEqual(["SEM004@1:14"]);
  });

  it("'%' only accepts int operands", () => {
    expect(errorMessages("float f = 5.0 % 2;")).toEqual([
      "Operator '%' cannot be applied to 'float' and 'int'",
    ]);
    expect(errorMessages("float f = 5 % 2.0;")).toHaveLength(1);
  });

  it("'==' between bool and int is rejected", () => {
    expect(errorMessages("bool b = true == 1;")).toEqual([
      "Operator '==' cannot be applied to 'bool' and 'int'",
    ]);
  });

  it("relational operators reject bool", () => {
    expect(errorsOf("bool b = true < false;")).toEqual(["SEM004@1:15"]);
  });

  it("unary minus rejects bool", () => {
    expect(errorMessages("bool b = -true;")).toEqual(["Operator '-' cannot be applied to 'bool'"]);
  });
});

describe("SEM005 invalid assignment", () => {
  it("passes for the same type and for int -> float widening", () => {
    expect(errorsOf("float f = 1; f = 2; f = 2.5; int i = 3; i = i * 2; bool b = 1 < 2;")).toEqual(
      [],
    );
  });

  it("float -> int is rejected", () => {
    expect(errorMessages("int count;\ncount = 2.5;")).toEqual([
      "Cannot assign 'float' to variable 'count' of type 'int'",
    ]);
    expect(errorsOf("int count = 1 + 0.5;")).toEqual(["SEM005@1:1"]);
  });

  it("bool <-> number is rejected in both directions", () => {
    expect(errorsOf("bool b = 5 + 3.2;")).toEqual(["SEM005@1:1"]);
    expect(errorMessages("bool b = 5 + 3.2;")).toEqual([
      "Cannot assign 'float' to variable 'b' of type 'bool'",
    ]);
    expect(errorMessages("int i; i = true;")).toEqual([
      "Cannot assign 'bool' to variable 'i' of type 'int'",
    ]);
  });

  it("does not cascade: a value with an error is not also an invalid assignment", () => {
    expect(errorsOf("int x = true * 2;")).toEqual(["SEM004@1:14"]);
  });
});

describe("SEM006 non-boolean condition", () => {
  it("passes for bool conditions", () => {
    expect(errorsOf("bool f = true; if (f) print 1; while (1 < 2 && f) f = false;")).toEqual([]);
  });

  it("fails for int or float conditions in if and while", () => {
    expect(errorMessages("int x = 1; while (x) x = x - 1;")).toEqual([
      "Condition of 'while' must be 'bool' but found 'int'",
    ]);
    expect(errorMessages("if (2.5) print 1;")).toEqual([
      "Condition of 'if' must be 'bool' but found 'float'",
    ]);
    expect(errorsOf("int x = 1;\nif (x + 1) print x;")).toEqual(["SEM006@2:7"]);
  });

  it("does not cascade: an undeclared condition is only SEM001", () => {
    expect(errorsOf("if (missing) print 1;").map((e) => e.slice(0, 6))).toEqual(["SEM001"]);
  });
});

describe("SEM007 invalid logical / unary operand", () => {
  it("passes for bool operands", () => {
    expect(errorsOf("bool a = true; bool b = !a && (a || false);")).toEqual([]);
  });

  it("fails for non-bool operands of && and ||", () => {
    expect(errorMessages("int x = 1; bool b = x && true;")).toEqual([
      "Operator '&&' requires bool operands but found 'int'",
    ]);
    expect(errorMessages("bool b = 1 || 2.5;")).toEqual([
      "Operator '||' requires bool operands but found 'int' and 'float'",
    ]);
  });

  it("fails for a non-bool operand of !", () => {
    expect(errorMessages("bool b = !5;")).toEqual([
      "Operator '!' requires a bool operand but found 'int'",
    ]);
  });

  it("the result of a bad comparison is still bool, so the surrounding code checks cleanly", () => {
    // Only the '<' is wrong; the && and the bool assignment are fine.
    expect(errorsOf("bool b = (true < 1) && false;").map((e) => e.slice(0, 6))).toEqual(["SEM004"]);
  });
});

describe("semantic warnings", () => {
  it("SEMW01 shadowing an outer variable", () => {
    const { warnings } = analyzeSource("int x = 1;\n{ float x = 2.0; print x; }");
    expect(warnings.map((w) => formatDiagnostic(w))).toEqual([
      "[Line 2:3] Semantic Warning SEMW01: Variable 'x' shadows the variable declared at line 1 in scope #0",
    ]);
  });

  it("SEMW02 use before any assignment, reported once per variable", () => {
    expect(warningCodes("int x; print x; print x;")).toEqual(["SEMW02"]);
    expect(warningCodes("int x; x = x + 1;")).toEqual(["SEMW02"]);
    expect(warningCodes("int x; x = 1; print x;")).toEqual([]);
  });

  it("SEMW03 division by literal zero", () => {
    expect(warningCodes("int x = 4 / 0; float f = 1.0 / 0.0; int m = 5 % 0;")).toEqual([
      "SEMW03",
      "SEMW03",
      "SEMW03",
    ]);
    expect(warningCodes("int x = 4 / 2;")).toEqual([]);
  });

  it("warnings are not errors", () => {
    expect(analyzeSource("int x; print x / 0;").errors).toEqual([]);
  });
});

describe("semantic: scoping and the symbol table", () => {
  it("a variable from an outer scope is visible and assignable in inner blocks", () => {
    expect(errorsOf("int total = 0; { { total = total + 1; } }")).toEqual([]);
  });

  it("records scope ids, levels and parents for nested blocks", () => {
    const source = "int a = 1;\n{\n  int b = 2;\n  {\n    int c = 3;\n  }\n}\n{\n  int d = 4;\n}";
    const { symbolTable } = analyzeSource(source);
    expect(
      symbolTable.scopes.map((s) => ({
        id: s.id,
        parent: s.parentId,
        level: s.level,
        names: s.entries.map((e) => e.name),
      })),
    ).toEqual([
      { id: 0, parent: null, level: 0, names: ["a"] },
      { id: 1, parent: 0, level: 1, names: ["b"] },
      { id: 2, parent: 1, level: 2, names: ["c"] },
      { id: 3, parent: 0, level: 1, names: ["d"] },
    ]);
  });

  it("reports several different errors in one program, in source order", () => {
    const source = [
      "int x = 1;", //          1
      "int x = 2;", //          2 SEM002
      "float f = 1.5;", //      3
      "x = f;", //              4 SEM005
      "while (x) {", //         5 SEM006
      "  bool ok = !x;", //     6 SEM007
      "}", //                   7
      "print ok;", //           8 SEM003
      "print nope + true;", //  9 SEM001
    ].join("\n");
    expect(errorsOf(source).map((e) => e.split("@")[0])).toEqual([
      "SEM002",
      "SEM005",
      "SEM006",
      "SEM007",
      "SEM003",
      "SEM001",
    ]);
  });
});

describe("type rules (pure functions)", () => {
  it("binary result types follow the table", () => {
    expect(binaryResultType("+", "int", "int")).toBe("int");
    expect(binaryResultType("/", "int", "float")).toBe("float");
    expect(binaryResultType("*", "float", "float")).toBe("float");
    expect(binaryResultType("%", "int", "int")).toBe("int");
    expect(binaryResultType("%", "float", "int")).toBeNull();
    expect(binaryResultType("<", "int", "float")).toBe("bool");
    expect(binaryResultType(">=", "bool", "bool")).toBeNull();
    expect(binaryResultType("==", "bool", "bool")).toBe("bool");
    expect(binaryResultType("!=", "int", "float")).toBe("bool");
    expect(binaryResultType("==", "bool", "int")).toBeNull();
    expect(binaryResultType("&&", "bool", "bool")).toBe("bool");
    expect(binaryResultType("||", "bool", "int")).toBeNull();
  });

  it("unary result types", () => {
    expect(unaryResultType("!", "bool")).toBe("bool");
    expect(unaryResultType("!", "int")).toBeNull();
    expect(unaryResultType("-", "int")).toBe("int");
    expect(unaryResultType("-", "float")).toBe("float");
    expect(unaryResultType("-", "bool")).toBeNull();
  });

  it("assignment compatibility", () => {
    expect(isAssignable("float", "int")).toBe(true);
    expect(isAssignable("int", "float")).toBe(false);
    expect(isAssignable("bool", "int")).toBe(false);
    expect(isAssignable("int", "bool")).toBe(false);
    expect(isAssignable("int", "error")).toBe(true);
  });
});

describe("semantic checklist", () => {
  it("has one passed row per rule when there are no errors", () => {
    const checklist = buildChecklist([]);
    expect(checklist.map((c) => c.code)).toEqual([
      "SEM001",
      "SEM002",
      "SEM003",
      "SEM004",
      "SEM005",
      "SEM006",
      "SEM007",
    ]);
    expect(checklist.every((c) => c.passed && c.count === 0)).toBe(true);
  });

  it("counts errors per rule", () => {
    const { errors } = analyzeSource("print a; print b; int x; int x;");
    const checklist = buildChecklist(errors);
    expect(checklist.find((c) => c.code === "SEM001")).toMatchObject({
      rule: "Undeclared variables",
      passed: false,
      count: 2,
    });
    expect(checklist.find((c) => c.code === "SEM002")).toMatchObject({ passed: false, count: 1 });
    expect(checklist.filter((c) => c.passed)).toHaveLength(5);
  });
});
