/**
 * Phase 6 tests: Three-Address Code generation.
 * The two manual examples are golden tests and must match EXACTLY.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { tokenize } from "../../src/compiler/lexer/lexer";
import { parse } from "../../src/compiler/parser/parser";
import { analyze } from "../../src/compiler/semantic/semanticAnalyzer";
import { generateTac } from "../../src/compiler/codegen/tacGenerator";
import { formatTacInstruction, printTac } from "../../src/compiler/codegen/tacPrinter";
import type { TacInstruction } from "../../src/compiler/codegen/tacTypes";

/** Compiles a valid program to TAC (asserting there are no earlier errors). */
function tacOf(source: string): TacInstruction[] {
  const lexed = tokenize(source);
  const parsed = parse(lexed.tokens);
  expect(lexed.errors).toEqual([]);
  expect(parsed.errors).toEqual([]);
  expect(analyze(parsed.ast).errors).toEqual([]);
  return generateTac(parsed.ast);
}

function tacText(source: string): string {
  return printTac(tacOf(source));
}

function lines(...instructions: string[]): string {
  return instructions.join("\n");
}

function readProgram(name: string): string {
  return readFileSync(new URL(`../programs/${name}`, import.meta.url), "utf8");
}

describe("TAC golden tests from the manual", () => {
  it("Section 4.6 example", () => {
    expect(tacText(readProgram("valid_manual_tac_example.mini"))).toBe(
      lines("a = 5", "b = 10", "t1 = b * 2", "t2 = a + t1", "c = t2"),
    );
  });

  it("Section 5.5 sample program", () => {
    expect(tacText(readProgram("valid_manual_sample.mini"))).toBe(
      lines(
        "x = 10",
        "y = 0",
        "flag = true",
        "L1:",
        "t1 = x > 0",
        "ifFalse t1 goto L2",
        "t2 = y + x",
        "y = t2",
        "t3 = x - 1",
        "x = t3",
        "goto L1",
        "L2:",
        "t4 = flag == true",
        "ifFalse t4 goto L3",
        "print y",
        "goto L4",
        "L3:",
        "print x",
        "L4:",
      ),
    );
  });
});

describe("TAC translation schemes", () => {
  it("declarations without initializer emit nothing; with initializer they assign", () => {
    expect(tacOf("int a; float b; bool c;")).toEqual([]);
    expect(tacText("int a = 1; float f = 2.50; bool b = false;")).toBe(
      lines("a = 1", "f = 2.50", "b = false"),
    );
  });

  it("int -> float widening needs no extra instruction", () => {
    expect(tacText("float f = 3;")).toBe("f = 3");
  });

  it("literals and variables are used directly, without temporaries", () => {
    expect(tacText("int a = 1; int b = a; print b; print 7;")).toBe(
      lines("a = 1", "b = a", "print b", "print 7"),
    );
  });

  it("expressions are translated in post-order, one temporary per operator", () => {
    expect(tacText("int a = 1; int b = 2; int r = (a + b) * (a - b) / 2;")).toBe(
      lines("a = 1", "b = 2", "t1 = a + b", "t2 = a - b", "t3 = t1 * t2", "t4 = t3 / 2", "r = t4"),
    );
  });

  it("unary operators", () => {
    expect(tacText("int a = 5; int b = -a; bool f = !true; float c = -2.5 * -a;")).toBe(
      lines(
        "a = 5",
        "t1 = -a",
        "b = t1",
        "t2 = !true",
        "f = t2",
        "t3 = -2.5",
        "t4 = -a",
        "t5 = t3 * t4",
        "c = t5",
      ),
    );
  });

  it("logical expressions are plain TAC operations (no short-circuit)", () => {
    expect(tacText("bool p = true; bool q = false; bool r = !p && q || p != q;")).toBe(
      lines(
        "p = true",
        "q = false",
        "t1 = !p",
        "t2 = t1 && q",
        "t3 = p != q",
        "t4 = t2 || t3",
        "r = t4",
      ),
    );
  });

  it("if without else uses one label", () => {
    expect(tacText("bool flag = true; if (flag) print 1;")).toBe(
      lines("flag = true", "ifFalse flag goto L1", "print 1", "L1:"),
    );
  });

  it("nested if inside while", () => {
    const source = "int i = 0;\nwhile (i < 3) {\n  if (i % 2 == 0) print i;\n  i = i + 1;\n}";
    expect(tacText(source)).toBe(
      lines(
        "i = 0",
        "L1:",
        "t1 = i < 3",
        "ifFalse t1 goto L2",
        "t2 = i % 2",
        "t3 = t2 == 0",
        "ifFalse t3 goto L3",
        "print i",
        "L3:",
        "t4 = i + 1",
        "i = t4",
        "goto L1",
        "L2:",
      ),
    );
  });

  it("else-if chain", () => {
    const source = "int g = 75;\nif (g >= 90) print 1;\nelse if (g >= 50) print 2;\nelse print 3;";
    expect(tacText(source)).toBe(
      lines(
        "g = 75",
        "t1 = g >= 90",
        "ifFalse t1 goto L1",
        "print 1",
        "goto L2",
        "L1:",
        "t2 = g >= 50",
        "ifFalse t2 goto L3",
        "print 2",
        "goto L4",
        "L3:",
        "print 3",
        "L4:",
        "L2:",
      ),
    );
  });

  it("nested while loops get their own label pairs", () => {
    const source =
      "int i = 0; int j;\nwhile (i < 2) {\n  j = 0;\n  while (j < 2) { j = j + 1; }\n  i = i + 1;\n}";
    expect(tacText(source)).toBe(
      lines(
        "i = 0",
        "L1:",
        "t1 = i < 2",
        "ifFalse t1 goto L2",
        "j = 0",
        "L3:",
        "t2 = j < 2",
        "ifFalse t2 goto L4",
        "t3 = j + 1",
        "j = t3",
        "goto L3",
        "L4:",
        "t4 = i + 1",
        "i = t4",
        "goto L1",
        "L2:",
      ),
    );
  });

  it("blocks just contribute their statements; unshadowed names are unchanged", () => {
    expect(tacText("int x = 1; { int y = 2; { print y; } } print x;")).toBe(
      lines("x = 1", "y = 2", "print y", "print x"),
    );
    // Sibling blocks reuse a name without shadowing anything: no renaming.
    expect(tacText("{ int t = 1; print t; } { int t = 2; print t; }")).toBe(
      lines("t = 1", "print t", "t = 2", "print t"),
    );
  });
});

describe("TAC renaming of shadowed variables", () => {
  const source = [
    "int x = 1;", //                 global x       -> x
    "{", //                          block scope #1
    "  int x = 2;", //               shadows global -> x_1
    "  print x;",
    "  {", //                        block scope #2
    "    int x = 3;", //             shadows x_1    -> x_2
    "    print x;",
    "  }",
    "  x = x + 1;", //               back to x_1
    "}",
    "print x;", //                   global x again
  ].join("\n");

  it("renames only shadowing variables, with the id of their scope", () => {
    expect(tacText(source)).toBe(
      lines(
        "x = 1",
        "x_1 = 2",
        "print x_1",
        "x_2 = 3",
        "print x_2",
        "t1 = x_1 + 1",
        "x_1 = t1",
        "print x",
      ),
    );
  });

  it("uses the same scope ids as the symbol table", () => {
    const parsed = parse(tokenize(source).tokens);
    const { symbolTable } = analyze(parsed.ast);
    const xScopes = symbolTable.scopes
      .filter((scope) => scope.entries.some((entry) => entry.name === "x"))
      .map((scope) => scope.id);
    expect(xScopes).toEqual([0, 1, 2]);
  });

  it("an initializer still refers to the outer variable", () => {
    expect(tacText("int x = 1; { int x = x + 1; print x; } print x;")).toBe(
      lines("x = 1", "t1 = x + 1", "x_1 = t1", "print x_1", "print x"),
    );
  });

  it("shadowing inside a while body is renamed consistently across loop iterations", () => {
    expect(tacText("int i = 0;\nwhile (i < 2) { int i = 5; print i; }")).toBe(
      lines(
        "i = 0",
        "L1:",
        "t1 = i < 2",
        "ifFalse t1 goto L2",
        "i_1 = 5",
        "print i_1",
        "goto L1",
        "L2:",
      ),
    );
  });

  it("avoids clashing with a source variable that already has the generated name", () => {
    expect(tacText("int x_1 = 9; int x = 1; { int x = 2; print x; } print x_1;")).toBe(
      lines("x_1 = 9", "x = 1", "x_1_2 = 2", "print x_1_2", "print x_1"),
    );
  });
});

describe("TAC bookkeeping", () => {
  it("temporaries and labels restart from 1 for every compilation", () => {
    const source = readProgram("valid_manual_sample.mini");
    expect(tacText(source)).toBe(tacText(source));
    expect(tacText("int a = 1 + 2;")).toBe(lines("t1 = 1 + 2", "a = t1"));
  });

  it("temporaries and labels never reuse a source variable's name", () => {
    const source =
      "int t1 = 5; int L1 = 0; int t3;\nwhile (L1 < 2) { t3 = t1 * 2 + 1; L1 = L1 + 1; }";
    expect(tacText(source)).toBe(
      lines(
        "t1 = 5",
        "L1 = 0",
        "L2:",
        "t2 = L1 < 2",
        "ifFalse t2 goto L3",
        "t4 = t1 * 2",
        "t5 = t4 + 1",
        "t3 = t5",
        "t6 = L1 + 1",
        "L1 = t6",
        "goto L2",
        "L3:",
      ),
    );
  });

  it("every instruction records the source line it came from", () => {
    const tac = tacOf(readProgram("valid_manual_sample.mini"));
    const mapped = tac.map((i) => `${i.sourceLine}: ${formatTacInstruction(i)}`);
    expect(mapped).toEqual([
      "4: x = 10",
      "5: y = 0",
      "6: flag = true",
      "7: L1:",
      "7: t1 = x > 0",
      "7: ifFalse t1 goto L2",
      "8: t2 = y + x",
      "8: y = t2",
      "9: t3 = x - 1",
      "9: x = t3",
      "7: goto L1",
      "7: L2:",
      "11: t4 = flag == true",
      "11: ifFalse t4 goto L3",
      "12: print y",
      "11: goto L4",
      "11: L3:",
      "14: print x",
      "11: L4:",
    ]);
  });

  it("an empty program produces no TAC", () => {
    expect(tacOf("")).toEqual([]);
    expect(printTac([])).toBe("");
  });
});
