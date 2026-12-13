/**
 * Functions and arrays of the C, C++ and Java modes (stage 3): parsing,
 * the function table and function scopes, every new semantic rule, and the
 * TAC for calls, returns and array access.
 *
 * A C program needs main (stage 5): `program` appends an empty main to a C
 * snippet that has none (its lines do not move), and `inMain` wraps
 * statements as the body of main (their lines move down by 2).
 */
import { describe, expect, it } from "vitest";
import {
  allErrors,
  compile,
  formatDiagnostic,
  formatReport,
  printAst,
  printTac,
  type AstNode,
  type CompilationResult,
  type Language,
} from "../../src/compiler/index";
import { canCompleteNormally, containsBreak } from "../../src/compiler/semantic/controlFlow";
import type { FunctionDeclNode } from "../../src/compiler/ast/astTypes";

/** The main appended to C and C++ snippets without one. */
const EMPTY_MAIN: Partial<Record<Language, string>> = {
  c: "int main(void) { return 0; }",
  cpp: "int main() { return 0; }",
};

/** In C and C++, `source` plus an empty main if it has none. */
function program(source: string, language: Language): string {
  const main = EMPTY_MAIN[language];
  return main !== undefined && !source.includes("main(") ? `${source}\n${main}` : source;
}

/** Statements as the body of main, with <stdbool.h> (lines move down by 2). */
function inMain(statements: string): string {
  return `#include <stdbool.h>\nint main(void) {\n${statements}\n}`;
}

/** Statements as the body of a C++ main (lines move down by 2). */
function inCppMain(statements: string): string {
  return `using namespace std;\nint main() {\n${statements}\n}`;
}

/** Statements as the body of Java's main (lines move down by 2). */
function inJavaMain(statements: string): string {
  return `public class Main {\npublic static void main(String[] args) {\n${statements}\n}\n}`;
}

/** Static methods in class Main, followed by an empty main (methods start on line 2). */
function javaClass(methods: string): string {
  return `public class Main {\n${methods}\npublic static void main(String[] args) { }\n}`;
}

/** Compiles a snippet (see `program`). */
function compileIn(source: string, language: Language = "c"): CompilationResult {
  return compile(program(source, language), language);
}

/** "CODE: message" for every error of every phase. */
function errors(source: string, language: Language = "c"): string[] {
  return allErrors(compileIn(source, language)).map((error) => `${error.code}: ${error.message}`);
}

/** Error codes of every phase. */
function codes(source: string, language: Language = "c"): string[] {
  return allErrors(compileIn(source, language)).map((error) => error.code);
}

/**
 * TAC text of a snippet that must compile without errors, without the
 * appended empty main, or (strip = true) without `func main:` / `end func`.
 */
function tac(source: string, language: Language = "c", strip = false): string {
  const result = compileIn(source, language);
  expect(allErrors(result).map(formatDiagnostic)).toEqual([]);
  const lines = printTac(result.tac ?? []).split("\n");
  if (strip) return lines.slice(1, -1).join("\n");
  const appended = program(source, language) !== source;
  return (appended ? lines.slice(0, -3) : lines).join("\n");
}

/** The body of the first function named main. */
function mainBody(result: CompilationResult): AstNode {
  const main = result.ast!.statements.find(
    (statement) => statement.kind === "FunctionDecl" && statement.name === "main",
  );
  if (main?.kind !== "FunctionDecl") throw new Error("expected main");
  return main.body;
}

describe("parser: functions", () => {
  it("parses definitions, parameters, calls and returns", () => {
    const result = compile(
      "int add(int a, int b) {\n  return a + b;\n}\nint main(void) { return add(1, 2); }",
      "c",
    );
    expect(allErrors(result)).toEqual([]);
    expect(printAst(result.ast!)).toBe(
      [
        "Program",
        "├── FunctionDecl (int add) [line 1]",
        "│   ├── Param (int a)",
        "│   ├── Param (int b)",
        "│   └── Body: Block",
        "│       └── Return [line 2]",
        "│           └── Value: BinaryOp (+)",
        "│               ├── Identifier a",
        "│               └── Identifier b",
        "└── FunctionDecl (int main) [line 4]",
        "    └── Body: Block",
        "        └── Return [line 4]",
        "            └── Value: Call add",
        "                ├── Arg 1: IntLiteral 1",
        "                └── Arg 2: IntLiteral 2",
      ].join("\n"),
    );
  });

  it("parses void functions, empty parameter lists and call statements", () => {
    const result = compileIn("void hello() { return; }\nvoid run() { hello(); }", "cpp");
    expect(allErrors(result)).toEqual([]);
    const ast = printAst(result.ast!);
    expect(ast).toContain("FunctionDecl (void hello)");
    expect(ast).toContain("ExprStmt [line 2]\n│           └── Call hello");
  });

  it("records the function rules in the parse trace", () => {
    const rules = compile("int f(int x) { return f(x); }", "c").parseTrace.map(
      (entry) => entry.rule,
    );
    expect(rules).toEqual(
      expect.arrayContaining(["functionDef", "param", "returnStatement", "call"]),
    );
  });

  it.each([
    [
      "int main() { int f() { return 1; } return 0; }",
      "SYN009: Function 'f' must be defined at the top level, not inside another function or block",
    ],
    [
      "int main() { void g() {} return 0; }",
      "SYN009: Function 'g' must be defined at the top level, not inside another function or block",
    ],
    [
      "int main() { void x; }",
      "SYN005: Unexpected 'void': 'void' can only be the return type of a function",
    ],
    [
      "int f(int a[]) { return 0; }",
      "UNS001: Array parameters are not supported in this compiler (C mode)",
    ],
    ["int f(a) { return 0; }", "SYN007: Expected a parameter type such as 'int' but found 'a'"],
    ["int f(int a { return 0; }", "SYN002: Expected ')' after the parameters of 'f' but found '{'"],
    ["int f(int a) return 0;", "SYN003: Expected '{' to start the body of 'f' but found 'return'"],
    ["int main() { return 0 }", "SYN001: Expected ';' after return statement but found '}'"],
    [
      "int main() { int x = f(1, 2; return 0; }",
      "SYN002: Expected ')' to close the call of 'f' but found ';'",
    ],
  ])("syntax error: %s", (source, message) => {
    expect(errors(source)[0]).toBe(message);
  });

  it("recovers after a bad function and checks the next one", () => {
    const result = compile("int f(int a { return 0; }\nint g() { return h; }", "c");
    expect(result.syntaxErrors.map((error) => error.code)).toEqual(["SYN002"]);
  });
});

describe("parser: arrays", () => {
  it("parses array declarations, initializer lists and element access", () => {
    const result = compile(inMain("int a[3] = {1, 2, 3};\nint b[] = {4, 5};\na[0] = b[1];"), "c");
    expect(allErrors(result)).toEqual([]);
    const ast = printAst(mainBody(result));
    expect(ast).toContain("ArrayDecl (int a[3]) [line 3]\n│   ├── [0]: IntLiteral 1");
    expect(ast).toContain("ArrayDecl (int b[2]) [line 4]");
    expect(ast).toContain(
      "ExprStmt [line 5]\n    └── AssignExpr (a[] =)\n        ├── Target: Index a\n        │   └── Index: IntLiteral 0\n        └── Value: Index b",
    );
  });

  it("mixes arrays and variables in one declaration", () => {
    const result = compile(inCppMain("double x = 1.5, v[4], y;"), "cpp");
    expect(allErrors(result)).toEqual([]);
    expect(printAst(result.ast!)).toContain("├── ArrayDecl (double v[4])");
  });

  it.each([
    [
      "int n = 3; int a[n];",
      "UNS001: Variable-length arrays (the size must be an integer literal) are not supported in this compiler (C mode)",
    ],
    [
      "int a[2][3];",
      "UNS001: Multi-dimensional arrays are not supported in this compiler (C++ mode)",
    ],
    [
      "int a[2]; a[0][1] = 1;",
      "UNS001: Multi-dimensional arrays are not supported in this compiler (C++ mode)",
    ],
    ["int a[];", "SYN010: Array 'a' needs a size, e.g. a[10], or an initializer list"],
    ["int a[3;", "SYN010: Expected ']' to close the size of array 'a' but found ';'"],
    [
      "int a[3] = 5;",
      "SYN010: Expected '{' to start the initializer list of array 'a' but found '5'",
    ],
    [
      "int a[2] = {1, 2;",
      "SYN003: Expected '}' to close the initializer list of array 'a' but found ';'",
    ],
    ["int a[3]; int x = a[1;", "SYN010: Expected ']' to close the index of 'a' but found ';'"],
    ["int x = (1 + 2)[0];", "SYN010: Only an array variable can be indexed with '[ ]'"],
  ])("syntax error: %s", (source, message) => {
    const language: Language = message.includes("C++") ? "cpp" : "c";
    expect(errors(language === "c" ? inMain(source) : inCppMain(source), language)[0]).toBe(
      message,
    );
  });

  it("keeps '[' and ']' invalid in mini", () => {
    expect(codes("int a; a = 1;", "mini")).toEqual([]);
    expect(compile("int a[3];", "mini").lexicalErrors.map((error) => error.code)).toEqual([
      "LEX001",
      "LEX001",
    ]);
  });
});

describe("semantic: functions", () => {
  it("fills the function table and one scope per function", () => {
    const result = compileIn("int sq(int x) { int y = x * x; return y; }\nvoid noop() {}");
    expect(allErrors(result)).toEqual([]);
    expect(result.functions).toEqual([
      {
        name: "sq",
        returnType: "int",
        params: [{ name: "x", type: "int" }],
        lineDeclared: 1,
        columnDeclared: 1,
      },
      { name: "noop", returnType: "void", params: [], lineDeclared: 2, columnDeclared: 1 },
      { name: "main", returnType: "int", params: [], lineDeclared: 3, columnDeclared: 1 },
    ]);
    const scopes = result.symbolTable.scopes;
    expect(
      scopes.map((scope) => [scope.id, scope.functionName, scope.entries.map((e) => e.name)]),
    ).toEqual([
      [0, undefined, []],
      [1, "sq", ["x", "y"]],
      [2, "noop", []],
      [3, "main", []],
    ]);
    expect(scopes[1].entries[0].isParameter).toBe(true);
  });

  it("allows calls before the definition and recursion", () => {
    expect(
      codes("int a() { return b(3); }\nint b(int n) { if (n == 0) return 0; return b(n - 1); }"),
    ).toEqual([]);
  });

  it("SEM009: undefined function, or calling a variable", () => {
    expect(errors("int main() { int v = 1; nope(v); v(); return 0; }")).toEqual([
      "SEM009: Function 'nope' is not defined",
      "SEM009: 'v' is a variable, not a function",
    ]);
  });

  it("SEM010: wrong number of arguments", () => {
    expect(errors("int f(int a) { return a; }\nint main() { return f(1, 2) + f(); }")).toEqual([
      "SEM010: Function 'f' expects 1 argument(s) but the call passes 2",
      "SEM010: Function 'f' expects 1 argument(s) but the call passes 0",
    ]);
  });

  it("SEM011: argument types, with widening allowed and narrowing warned in C", () => {
    const source = javaClass(
      "static double h(double d, boolean b) { return d; }\nstatic void g() { h(1, true); h(true, 2.5); }",
    );
    expect(errors(source, "java").length).toBe(2);
    expect(errors(source, "java")[0]).toBe(
      "SEM011: Argument 1 of 'h' must be 'double' (parameter 'd') but found 'boolean'",
    );
    expect(errors("int k(int i) { return i; }\nint main() { return k(2.5); }", "c")).toEqual([]);
    expect(
      compile(
        "int k(int i) { return i; }\nint main() { return k(2.5); }",
        "c",
      ).semanticWarnings.map((w) => w.code),
    ).toEqual(["SEMW04"]);
  });

  it("SEM012: invalid returns", () => {
    expect(
      errors(
        javaClass(
          "static void v() { return 2; }\nstatic int i() { return; }\nstatic int j() { return true; }",
        ),
        "java",
      ),
    ).toEqual([
      "SEM012: Function 'v' returns void, so 'return' cannot have a value",
      "SEM012: Function 'i' must return a value of type 'int'",
      "SEM012: Function 'j' must return 'int' but this returns 'boolean'",
    ]);
    expect(
      compile("int r() { return 2.5; }", "cpp").semanticWarnings.map((w) => w.message),
    ).toEqual([
      "Implicit conversion from 'double' to 'int' in the return value of 'r' drops the fractional part",
    ]);
  });

  it("SEM013: missing return on some path", () => {
    expect(errors("int f(int x) { if (x > 0) return 1; }")).toEqual([
      "SEM013: Function 'f' must return a value of type 'int' on every path, but can reach its end without 'return'",
    ]);
    expect(codes("int g(int x) { if (x > 0) return 1; else return 2; }")).toEqual([]);
    expect(codes("int h() { while (true) { } }", "cpp")).toEqual([]);
    expect(codes("int h2() { while (1) { } }")).toEqual([]);
    expect(codes("int k() { while (true) { break; } }", "cpp")).toEqual(["SEM013"]);
    expect(codes("int m() { for (;;) { } }")).toEqual([]);
    expect(codes("int n() { do { return 1; } while (false); }", "cpp")).toEqual([]);
    expect(codes("void v() { }")).toEqual([]);
  });

  it("SEM002: duplicate functions and parameters; locals cannot redeclare parameters", () => {
    expect(
      errors(
        "int f() { return 1; }\nint f() { return 2; }\nint g(int a, int a) { int b; int b; return a; }",
      ),
    ).toEqual([
      "SEM002: Function 'f' is already defined (first defined at line 1)",
      "SEM002: Variable 'a' is already declared in this scope (first declared at line 3)",
      "SEM002: Variable 'b' is already declared in this scope (first declared at line 3)",
    ]);
    expect(codes("int g(int a) { int a = 2; return a; }")).toEqual(["SEM002"]);
  });

  it("a function cannot see the local variables of another function", () => {
    expect(errors("int g() { int x = 1; return x; }\nint f() { return x; }", "cpp")).toEqual([
      "SEM003: Variable 'x' is not visible here; it was declared at line 1 inside block scope #1, which has ended",
    ]);
    expect(
      compileIn("int g() { int x = 1; return x; }\nint f(int x) { return x; }", "cpp")
        .semanticWarnings,
    ).toEqual([]);
  });

  it("break and continue do not cross a function boundary", () => {
    expect(codes("int main() { while (1) { } return 0; }\nvoid f() { break; }")).toEqual([
      "SEM008",
    ]);
  });

  it("void results cannot be used as values", () => {
    expect(errors("void v() {}\nint main() { int x = v(); return v() + 1; }", "c")).toEqual([
      "SEM005: Cannot assign 'void' to variable 'x' of type 'int'",
      "SEM004: Operator '+' cannot be applied to 'void' and 'int'",
    ]);
  });

  it("does not warn about unused results of calls", () => {
    expect(
      compile("int f() { return 1; }\nint main() { f(); return 0; }", "c").semanticWarnings,
    ).toEqual([]);
  });
});

describe("semantic: arrays", () => {
  it("SEM014: whole-array use, non-arrays, sizes and initializers", () => {
    expect(
      errors(
        "int main() {\n int a[2]; int b[2]; int x = 0;\n a = b; x = a + 1; x[0] = 1; x = f(a);\n int z[0]; int w[1] = {1, 2};\n return 0;\n}\nint f(int p) { return p; }",
      ),
    ).toEqual([
      "SEM014: Array 'b' cannot be used as a whole; use one element, e.g. b[0]",
      "SEM014: Array 'a' cannot be used as a whole; use one element, e.g. a[0]",
      "SEM014: Array 'a' cannot be used as a whole; use one element, e.g. a[0]",
      "SEM014: 'x' is not an array and cannot be indexed",
      "SEM014: Array 'a' cannot be used as a whole; use one element, e.g. a[0]",
      "SEM014: Array 'z' must have a positive size, not 0",
      "SEM014: Array 'w' has size 1 but 2 initial values",
    ]);
  });

  it("SEM015: the index must be an integer", () => {
    expect(
      errors(inJavaMain("int[] a = new int[3]; double d = 1.0; a[d] = 1; int c = a['a'];"), "java"),
    ).toEqual(["SEM015: Array index must be an integer but found 'double'"]);
    expect(codes(inJavaMain("int[] a = new int[3]; a[true] = 1;"), "java")).toEqual(["SEM015"]);
    expect(codes(inMain("int a[3]; a[true] = 1;"), "c")).toEqual([]);
  });

  it("SEM016: constant indexes outside the array", () => {
    expect(errors(inMain("int a[3]; a[3] = 1; a[-1] = 2; a[2] = 3;"))).toEqual([
      "SEM016: Index 3 is out of bounds for array 'a' of size 3 (valid: 0 to 2)",
      "SEM016: Index -1 is out of bounds for array 'a' of size 3 (valid: 0 to 2)",
    ]);
  });

  it("checks element types like assignments", () => {
    expect(errors(inJavaMain("boolean[] f = {true, 3};"), "java")).toEqual([
      "SEM005: Cannot assign 'int' to variable 'f[1]' of type 'boolean'",
    ]);
    expect(
      errors(inJavaMain("int[] a = new int[2]; a[0] = true; a[1] += 1.5; a[1]++;"), "java"),
    ).toEqual(["SEM005: Cannot assign 'boolean' to variable 'a[...]' of type 'int'"]);
    expect(codes(inMain("bool g[2]; g[0]++;"), "c")).toEqual(["SEM004"]);
    expect(codes(inMain("int q[2]; int u = q[0] + undefinedName[0];"), "c")).toEqual(["SEM001"]);
  });

  it("shows arrays with their size in the report's symbol table", () => {
    expect(formatReport(compile(inMain("char s[4];"), "c"))).toContain("s     char[4]");
  });
});

describe("control-flow helpers", () => {
  /** The body of the first function in `source`. */
  function body(source: string): FunctionDeclNode["body"] {
    const first = compile(source, "c").ast!.statements[0];
    if (first.kind !== "FunctionDecl") throw new Error("expected a function");
    return first.body;
  }

  it("ignores breaks of nested loops", () => {
    const loop = body("void f() { while (true) { for (;;) { break; } } }").statements[0];
    expect(loop.kind).toBe("While");
    if (loop.kind === "While") expect(containsBreak(loop.body)).toBe(false);
    expect(canCompleteNormally(loop)).toBe(false);
  });

  it("finds breaks inside if branches", () => {
    const loop = body("void f(int x) { do { if (x > 1) { } else break; } while (true); }")
      .statements[0];
    expect(canCompleteNormally(loop)).toBe(true);
  });

  it("a do-while whose body always returns cannot complete", () => {
    expect(canCompleteNormally(body("int f() { do { return 1; } while (true); }"))).toBe(false);
    expect(canCompleteNormally(body("void f() { do { } while (true); }"))).toBe(false);
    expect(canCompleteNormally(body("void f() { for (; false;) { } }"))).toBe(true);
  });
});

describe("TAC: functions and arrays", () => {
  it("recursive factorial", () => {
    expect(tac("int fact(int n) {\n  if (n <= 1) return 1;\n  return n * fact(n - 1);\n}")).toBe(
      [
        "func fact(n):",
        "t1 = n <= 1",
        "ifFalse t1 goto L1",
        "return 1",
        "L1:",
        "t2 = n - 1",
        "param t2",
        "t3 = call fact, 1",
        "t4 = n * t3",
        "return t4",
        "end func",
      ].join("\n"),
    );
  });

  it("fibonacci with two recursive calls", () => {
    expect(
      tac(
        javaClass("static int fib(int n) { if (n < 2) return n; return fib(n - 1) + fib(n - 2); }"),
        "java",
      )
        .split("\n")
        .slice(0, -2)
        .join("\n"),
    ).toBe(
      [
        "func fib(n):",
        "t1 = n < 2",
        "ifFalse t1 goto L1",
        "return n",
        "L1:",
        "t2 = n - 1",
        "param t2",
        "t3 = call fib, 1",
        "t4 = n - 2",
        "param t4",
        "t5 = call fib, 1",
        "t6 = t3 + t5",
        "return t6",
        "end func",
      ].join("\n"),
    );
  });

  it("void functions, call statements and nested calls", () => {
    expect(
      tac(
        "int twice(int x) { return 2 * x; }\nvoid show(int v) { return; }\nint main() { show(twice(twice(3))); return 0; }",
        "cpp",
      ),
    ).toBe(
      [
        "func twice(x):",
        "t1 = 2 * x",
        "return t1",
        "end func",
        "func show(v):",
        "return",
        "end func",
        "func main:",
        "param 3",
        "t2 = call twice, 1",
        "param t2",
        "t3 = call twice, 1",
        "param t3",
        "call show, 1",
        "return 0",
        "end func",
      ].join("\n"),
    );
  });

  it("sum of an array in a loop", () => {
    expect(
      tac(
        "int main() {\n  int a[4] = {3, 1, 4, 1};\n  int s = 0;\n  for (int i = 0; i < 4; i++) s += a[i];\n  return s;\n}",
      ),
    ).toBe(
      [
        "func main:",
        "array a[4]",
        "a[0] = 3",
        "a[1] = 1",
        "a[2] = 4",
        "a[3] = 1",
        "s = 0",
        "i = 0",
        "L1:",
        "t1 = i < 4",
        "ifFalse t1 goto L3",
        "t2 = a[i]",
        "s = s + t2",
        "L2:",
        "i = i + 1",
        "goto L1",
        "L3:",
        "return s",
        "end func",
      ].join("\n"),
    );
  });

  it("element updates and compound assignment on elements", () => {
    expect(
      tac(
        inMain("int b[2]; int i = 1; b[i] = 5; b[i] *= 2; b[0]++; int o = b[1]--; int p = ++b[0];"),
        "c",
        true,
      ),
    ).toBe(
      [
        "array b[2]",
        "i = 1",
        "b[i] = 5",
        "t1 = b[i]",
        "t2 = t1 * 2",
        "b[i] = t2",
        "t3 = b[0]",
        "t4 = t3 + 1",
        "b[0] = t4",
        "t5 = b[1]",
        "t6 = t5 - 1",
        "b[1] = t6",
        "o = t5",
        "t7 = b[0]",
        "t8 = t7 + 1",
        "b[0] = t8",
        "p = t8",
      ].join("\n"),
    );
  });

  it("locals of different functions keep their names; function scopes are not shadows", () => {
    expect(
      tac("int f(int x) { int y = x; return y; }\nint g() { int x = 2; int y = x; return y; }"),
    ).toBe(
      [
        "func f(x):",
        "y = x",
        "return y",
        "end func",
        "func g:",
        "x = 2",
        "y = x",
        "return y",
        "end func",
      ].join("\n"),
    );
  });

  it("puts function boundaries at column 0 in the report", () => {
    const report = formatReport(compileIn("void f() { }"));
    expect(report).toContain("001  func f:");
    expect(report).toContain("002  end func");
    expect(report).toContain("Functions:\nName  Returns  Parameters  Line Declared");
  });
});
