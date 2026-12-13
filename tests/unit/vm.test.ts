/**
 * The TAC virtual machine (stage 4).
 *
 * Output is observed through mini's `print`. C, C++ and Java get their own
 * output statements in stages 5-7; until then their results are checked
 * with an "assert" idiom: `if (!(condition)) zero = 1 / zero;` turns a false
 * condition into a "Division by zero" runtime error.
 */
import { describe, expect, it } from "vitest";
import {
  allErrors,
  binaryOperation,
  compile,
  convertTo,
  formatFloat,
  formatCount,
  formatRunResult,
  formatRuntimeError,
  parseLiteral,
  runProgram,
  runTac,
  type Language,
  type RunOptions,
  type RunResult,
  type ScalarValue,
  type TacInstruction,
  type TacProgram,
  unaryOperation,
} from "../../src/compiler/index";

/** Compiles and runs; the program must compile without errors. */
function run(source: string, language: Language = "mini", options: RunOptions = {}): RunResult {
  const result = compile(source, language, { ...options, run: true });
  expect(allErrors(result)).toEqual([]);
  return result.run!;
}

/** stdout of a mini program that must run without runtime errors. */
function output(source: string): string {
  const result = run(source);
  expect(result.errors).toEqual([]);
  return result.stdout;
}

/** The runtime error messages of a program. */
function runtimeErrors(
  source: string,
  language: Language = "c",
  options: RunOptions = {},
): string[] {
  return run(source, language, options).errors.map(formatRuntimeError);
}

/**
 * Runs `definitions` plus a main that checks `condition` (C mode, with
 * <stdbool.h>). Returns true if the condition held (no runtime error).
 */
function holds(definitions: string, body: string, condition: string): boolean {
  const source = `#include <stdbool.h>\n${definitions}\nint main() {\n  int zero = 0;\n  ${body}\n  if (!(${condition})) zero = 1 / zero;\n  return 0;\n}`;
  const result = run(source, "c");
  return result.errors.length === 0;
}

/** A TAC instruction list with no declared variables, for hand-built tests. */
function program(instructions: TacInstruction[], types: Record<string, string> = {}): TacProgram {
  return {
    instructions,
    variableTypes: { "": types as TacProgram["variableTypes"][string] },
  };
}

describe("VM: mini programs", () => {
  it("prints values, one per line", () => {
    expect(
      output("int a = 6; float f = 2.5; bool b = true; print a; print f; print b; print !b;"),
    ).toBe("6\n2.5\ntrue\nfalse\n");
  });

  it("does integer and floating-point arithmetic", () => {
    expect(
      output(
        "print 7 / 2; print 0 - 7 / 2; print 7 % 3; print (0 - 7) % 3; print 7.0 / 2; print 2 * 3 + 4;",
      ),
    ).toBe("3\n-3\n1\n-1\n3.5\n10\n");
  });

  it("converts on assignment: int stored in a float variable becomes 3.0", () => {
    expect(output("float f = 3; print f; print f / 2;")).toBe("3.0\n1.5\n");
  });

  it("runs loops and if/else", () => {
    expect(
      output(
        "int i = 0; int s = 0;\nwhile (i < 5) { i = i + 1; if (i % 2 == 0) { s = s + i; } else { s = s - 1; } }\nprint s;",
      ),
    ).toBe("3\n");
  });

  it("keeps shadowed variables apart", () => {
    expect(output("int x = 1; { int x = 2; print x; } print x;")).toBe("2\n1\n");
  });

  it("runs the manual's sample program", () => {
    const source =
      "int x = 10;\nint y = 0;\nwhile (x > 0) {\n  y = y + x;\n  x = x - 1;\n}\nprint y;";
    expect(output(source)).toBe("55\n");
  });

  it("counts executed instructions", () => {
    expect(run("int a = 1; print a;").steps).toBe(2);
    // i = 0; then 3 x (L1, t1 = i < 3, ifFalse, t2 = i + 1, i = t2, goto L1); then L1, t1, ifFalse, L2
    expect(run("int i = 0; while (i < 3) { i = i + 1; }").steps).toBe(1 + 3 * 6 + 4);
  });

  it("reads an unassigned variable as zero", () => {
    expect(output("int z; float g; bool b; print z; print g; print b;")).toBe("0\n0.0\nfalse\n");
  });
});

describe("VM: C-family programs (checked with the assert idiom)", () => {
  it("the assert idiom detects a false condition", () => {
    expect(holds("", "int a = 1;", "a == 1")).toBe(true);
    expect(holds("", "int a = 1;", "a == 2")).toBe(false);
  });

  it("recursion: factorial and fibonacci", () => {
    const fact = "int fact(int n) { if (n <= 1) return 1; return n * fact(n - 1); }";
    const fib = "int fib(int n) { if (n < 2) return n; return fib(n - 1) + fib(n - 2); }";
    expect(holds(fact, "", "fact(5) == 120 && fact(10) == 3628800")).toBe(true);
    expect(holds(fib, "", "fib(15) == 610")).toBe(true);
  });

  it("arrays: sum, initializer list and zero-filled elements", () => {
    const body = "int a[5] = {1, 2, 3};\n  int s = 0;\n  for (int i = 0; i < 5; i++) s += a[i];";
    expect(holds("", body, "s == 6 && a[4] == 0")).toBe(true);
  });

  it("element updates: a[i]++, compound and prefix", () => {
    const body = "int b[2]; b[0] = 5; int old = b[0]++; b[1] += 7; int pre = ++b[1];";
    expect(holds("", body, "old == 5 && b[0] == 6 && pre == 8 && b[1] == 8")).toBe(true);
  });

  it("nested loops with break and continue", () => {
    const body = [
      "int count = 0;",
      "for (int i = 0; i < 10; i++) {",
      "    if (i == 7) break;",
      "    if (i % 2 == 1) continue;",
      "    for (int j = 0; j < 3; j++) count++;",
      "  }",
    ].join("\n  ");
    expect(holds("", body, "count == 12")).toBe(true);
  });

  it("do-while runs its body at least once", () => {
    expect(holds("", "int n = 0; do { n++; } while (n > 5);", "n == 1")).toBe(true);
  });

  it("short-circuit && skips a division by zero", () => {
    expect(
      holds(
        "",
        "int d = 0; bool ok = d != 0 && 10 / d > 1; bool any = d == 0 || 10 / d > 1;",
        "!ok && any",
      ),
    ).toBe(true);
  });

  it("postfix and prefix increments, compound assignment", () => {
    expect(
      holds(
        "",
        "int i = 5; int a = i++; int b = ++i; i *= 3; i -= 1;",
        "a == 5 && b == 7 && i == 20",
      ),
    ).toBe(true);
  });

  it("integer semantics: truncating division, wrap-around, narrowing, char", () => {
    const body =
      "int big = 2147483647; big = big + 1; int x = 2.9; int neg = -7 / 2; char c = 'a'; c++; int code = c + 1;";
    expect(
      holds("", body, "big == -2147483647 - 1 && x == 2 && neg == -3 && c == 'b' && code == 99"),
    ).toBe(true);
  });

  it("C conditions accept numbers; doubles keep their fraction", () => {
    expect(
      holds(
        "",
        "int n = 3; int loops = 0; while (n) { n--; loops++; } double h = 7 / 2.0;",
        "loops == 3 && h == 3.5",
      ),
    ).toBe(true);
  });

  it("passes arguments by value and converts them to the parameter type", () => {
    const defs =
      "double half(double v) { return v / 2; }\nint bump(int k) { k = k + 1; return k; }";
    expect(
      holds(
        defs,
        "int k = 1; int r = bump(k); double h = half(3);",
        "k == 1 && r == 2 && h == 1.5",
      ),
    ).toBe(true);
  });

  it("void functions: falling off the end returns", () => {
    const result = run(
      "void nothing(int a) { a = a + 1; }\nint main() { nothing(1); return 0; }",
      "c",
    );
    expect(result.errors).toEqual([]);
    // skip f, skip main, then in main: param, call, t1 = a + 1, a = t1, end func, return 0
    expect(result.steps).toBe(8);
  });

  it("skips function bodies and calls main after the top-level code", () => {
    // No source mode has top-level code next to functions any more, so the
    // TAC is built by hand: a = 1 runs first, f is skipped, then main runs.
    const result = runTac(
      program([
        { kind: "FunctionBegin", name: "f", params: [], returnType: "int", sourceLine: 2 },
        { kind: "Return", value: "1", sourceLine: 2 },
        { kind: "FunctionEnd", name: "f", sourceLine: 2 },
        { kind: "Assign", target: "a", source: "1", sourceLine: 1 },
        { kind: "FunctionBegin", name: "main", params: [], returnType: "int", sourceLine: 3 },
        { kind: "BinaryOp", target: "t1", left: "1", operator: "/", right: "0", sourceLine: 3 },
        { kind: "FunctionEnd", name: "main", sourceLine: 3 },
      ]),
    );
    expect(result.errors.map(formatRuntimeError)).toEqual([
      "[Line 3] Runtime Error: Division by zero",
    ]);
  });

  it("works the same in Java mode", () => {
    const source =
      "public class Main {\n  static int sq(int v) { return v * v; }\n  public static void main(String[] args) { int z = 0; if (sq(9) != 81) z = 1 / z; }\n}";
    expect(run(source, "java").errors).toEqual([]);
  });
});

describe("VM: runtime errors", () => {
  it("integer division and modulo by zero", () => {
    expect(runtimeErrors("int main() {\n  int d = 0;\n  int q = 5 / d;\n  return 0;\n}")).toEqual([
      "[Line 3] Runtime Error: Division by zero",
    ]);
    expect(runtimeErrors("int main() { int d = 0; return 5 % d; }")).toEqual([
      "[Line 1] Runtime Error: Modulo by zero",
    ]);
  });

  it("floating-point division by zero is not an error", () => {
    expect(run("float f = 1.0 / 0; print f;").stdout).toBe("Infinity\n");
  });

  it("array index out of bounds", () => {
    expect(
      runtimeErrors(
        "int main() {\n  int a[3];\n  for (int i = 0; i <= 3; i++) a[i] = i;\n  return 0;\n}",
      ),
    ).toEqual(["[Line 3] Runtime Error: Array index 3 is out of bounds for array 'a' of size 3"]);
    expect(runtimeErrors("int main() { int a[2]; int i = -1; return a[i]; }")).toEqual([
      "[Line 1] Runtime Error: Array index -1 is out of bounds for array 'a' of size 2",
    ]);
  });

  it("stops an infinite loop at the step limit", () => {
    const result = run("int main() {\n  int n = 0;\n  while (1) n++;\n  return 0;\n}", "c");
    expect(result.errors.map(formatRuntimeError)).toEqual([
      "[Line 3] Runtime Error: Execution limit reached: stopped after 1,000,000 instructions (is there an infinite loop?)",
    ]);
    expect(result.steps).toBe(1_000_000);
  });

  it("accepts a custom step limit", () => {
    const result = run("int i = 0; while (true) { i = i + 1; }", "mini", { maxSteps: 50 });
    expect(result.steps).toBe(50);
    expect(result.errors[0].message).toContain("stopped after 50 instructions");
  });

  it("stops infinite recursion with a stack overflow", () => {
    const source = "int down(int n) { return down(n + 1); }\nint main() { return down(0); }";
    expect(runtimeErrors(source, "c", { maxCallDepth: 100 })).toEqual([
      "[Line 1] Runtime Error: Call stack overflow: more than 100 nested calls (is there infinite recursion?)",
    ]);
  });

  it("keeps the output printed before the error", () => {
    const result = run("print 1; print 2 / (1 - 1); print 3;");
    expect(result.stdout).toBe("1\n");
    expect(result.errors).toHaveLength(1);
  });

  it("does not run a program with compile errors", () => {
    const result = compile("print x;", "mini", { run: true });
    expect(result.run).toEqual({
      stdout: "",
      errors: [{ message: "Program not run: fix the compile errors first", line: 0 }],
      steps: 0,
    });
    expect(compile("print 1;").run).toBeUndefined();
    expect(runProgram(compile("print 1;")).stdout).toBe("1\n");
  });
});

describe("VM: input (read)", () => {
  const readAll = program(
    [
      { kind: "Read", target: "n", valueType: "int", sourceLine: 1 },
      { kind: "Read", target: "d", valueType: "double", sourceLine: 2 },
      { kind: "Read", target: "c", valueType: "char", sourceLine: 3 },
      { kind: "Read", target: "b", valueType: "bool", sourceLine: 4 },
      { kind: "Print", value: "n", sourceLine: 5 },
      { kind: "Print", value: "d", sourceLine: 5 },
      { kind: "Print", value: "c", sourceLine: 5 },
      { kind: "Print", value: "b", sourceLine: 5 },
    ],
    { n: "int", d: "double", c: "char", b: "bool" },
  );

  it("reads whitespace-separated values of each type", () => {
    expect(runTac(readAll, { stdin: "  -42\n2.5\tx true" })).toEqual({
      stdout: "-42\n2.5\nx\ntrue\n",
      errors: [],
      steps: 8,
    });
    expect(runTac(readAll, { stdin: "+7 3 z 0" }).stdout).toBe("7\n3.0\nz\nfalse\n");
  });

  it("reports missing input", () => {
    expect(runTac(readAll, { stdin: "1 2.0" }).errors).toEqual([
      { message: "Input ended: no char value left to read into 'c'", line: 3 },
    ]);
    expect(runTac(readAll).errors[0].message).toBe(
      "Input ended: no int value left to read into 'n'",
    );
  });

  it.each([
    ["abc 1 x true", "Invalid input 'abc': expected an int value for 'n'"],
    ["1 2.5.1 x true", "Invalid input '2.5.1': expected a double value for 'd'"],
    ["1 - x true", "Invalid input '-': expected a double value for 'd'"],
    ["1 2 x yes", "Invalid input 'yes': expected a bool value for 'b'"],
  ])("reports invalid input %j", (stdin, message) => {
    expect(runTac(readAll, { stdin }).errors[0].message).toBe(message);
  });
});

describe("VM: hand-built TAC edge cases", () => {
  it("reports a jump to a missing label and a missing function", () => {
    expect(runTac(program([{ kind: "Goto", label: "L9", sourceLine: 4 }])).errors).toEqual([
      { message: "Label 'L9' does not exist", line: 4 },
    ]);
    expect(
      runTac(program([{ kind: "Call", target: null, callee: "nope", argCount: 0, sourceLine: 2 }]))
        .errors[0].message,
    ).toBe("Function 'nope' does not exist");
  });

  it("reports reading a temporary that has no value", () => {
    expect(runTac(program([{ kind: "Print", value: "t9", sourceLine: 1 }])).errors[0].message).toBe(
      "'t9' has no value",
    );
  });

  it("reports misuse of arrays", () => {
    const decl: TacInstruction = {
      kind: "ArrayDecl",
      array: "a",
      size: 2,
      elementType: "int",
      sourceLine: 1,
    };
    expect(
      runTac(program([decl, { kind: "Print", value: "a", sourceLine: 2 }])).errors[0].message,
    ).toBe("Array 'a' used as a value");
    expect(
      runTac(program([{ kind: "ArrayLoad", target: "t1", array: "x", index: "0", sourceLine: 1 }]))
        .errors[0].message,
    ).toBe("'x' is not an array");
  });

  it("an `end func` outside a call is an error", () => {
    expect(
      runTac(program([{ kind: "FunctionEnd", name: "f", sourceLine: 1 }])).errors[0].message,
    ).toBe("'return' outside a function");
  });

  it("indexes arrays with bool and char values", () => {
    const code: TacInstruction[] = [
      { kind: "ArrayDecl", array: "a", size: 2, elementType: "double", sourceLine: 1 },
      { kind: "ArrayStore", array: "a", index: "true", value: "5", sourceLine: 1 },
      { kind: "ArrayLoad", target: "t1", array: "a", index: "true", sourceLine: 1 },
      { kind: "Print", value: "t1", sourceLine: 1 },
      { kind: "UnaryOp", target: "t2", operator: "-", operand: "'a'", sourceLine: 1 },
      { kind: "Print", value: "t2", sourceLine: 1 },
    ];
    expect(runTac(program(code)).stdout).toBe("5.0\n-97\n");
  });
});

describe("VM: formatting", () => {
  it("formats counts with thousands separators", () => {
    expect([0, 999, 1000, 1234567].map(formatCount)).toEqual(["0", "999", "1,000", "1,234,567"]);
  });

  it("formats the run section of the CLI report", () => {
    expect(formatRunResult({ stdout: "hi\n", errors: [], steps: 1200 })).toBe(
      [
        "================================================================",
        " Program Output",
        "================================================================",
        "hi",
        "",
        "Finished normally after 1,200 instruction(s).",
        "",
      ].join("\n"),
    );
    expect(
      formatRunResult({ stdout: "", errors: [{ message: "Division by zero", line: 3 }], steps: 4 }),
    ).toContain(
      "(no output)\n\n[Line 3] Runtime Error: Division by zero\nStopped after 4 instruction(s).",
    );
  });
});

describe("VM: operations and values", () => {
  const int = (value: number): ScalarValue => ({ kind: "int", value });
  const float = (value: number): ScalarValue => ({ kind: "float", value });
  const bool = (value: boolean): ScalarValue => ({ kind: "bool", value });

  it("computes in floating point when either side is a float", () => {
    expect(binaryOperation("-", float(5), int(2))).toEqual(float(3));
    expect(binaryOperation("*", int(3), float(0.5))).toEqual(float(1.5));
    expect(binaryOperation("%", float(7.5), int(2))).toEqual(float(1.5));
    expect(binaryOperation("+", float(0.25), float(0.25))).toEqual(float(0.5));
  });

  it("treats bool and char as integers in arithmetic", () => {
    expect(binaryOperation("+", bool(true), int(1))).toEqual(int(2));
    expect(binaryOperation("*", { kind: "char", value: 2 }, int(3))).toEqual(int(6));
    expect(unaryOperation("-", bool(true))).toEqual(int(-1));
    expect(unaryOperation("-", float(2))).toEqual(float(-2));
  });

  it("compares and combines", () => {
    expect(
      (["<", ">", "<=", ">=", "==", "!="] as const).map(
        (op) => (binaryOperation(op, int(2), float(2)) as { value: boolean }).value,
      ),
    ).toEqual([false, false, true, true, true, false]);
    expect(binaryOperation("||", int(0), float(0.5))).toEqual(bool(true));
    expect(binaryOperation("&&", int(3), bool(false))).toEqual(bool(false));
    expect(binaryOperation("==", bool(true), int(1))).toEqual(bool(true));
  });

  it("converts and formats values", () => {
    expect(convertTo(float(-2.9), "int")).toEqual(int(-2));
    expect(convertTo(float(66.7), "char")).toEqual({ kind: "char", value: 66 });
    expect(convertTo(float(0.5), "bool")).toEqual(bool(true));
    expect([NaN, -Infinity, 1e21, 0.1].map(formatFloat)).toEqual([
      "NaN",
      "-Infinity",
      "1e+21",
      "0.1",
    ]);
    expect(parseLiteral("x1")).toBeNull();
    expect(parseLiteral("'\n'")).toEqual({ kind: "char", value: 10 });
  });
});
