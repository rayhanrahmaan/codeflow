/**
 * Java mode (stage 7): '.' in the lexer; imports, class Main, static
 * methods, System.out.print/println with `+`, Scanner, final and Java array
 * declarations in the parser; imports, Scanner reads, array.length, final
 * and main in the semantic analyzer; the TAC for them; and Java programs
 * run on the VM with Java's output formats.
 */
import { describe, expect, it } from "vitest";
import {
  allErrors,
  compile,
  formatDiagnostic,
  printAst,
  printTac,
  tokenize,
  type CompilationResult,
  type RunOptions,
  type RunResult,
} from "../../src/compiler/index";
import { formatJava, formatJavaDouble } from "../../src/compiler/vm/format";

/** A Java program: the Scanner import, class Main, then main with `body` (body starts on line 4). */
function inMain(body: string, methods = ""): string {
  return `import java.util.Scanner;\npublic class Main {\n${methods}public static void main(String[] args) {\n${body}\n}\n}`;
}

/** "CODE: message" for every error of every phase. */
function errors(source: string): string[] {
  return allErrors(compile(source, "java")).map((error) => `${error.code}: ${error.message}`);
}

/** Error codes of every phase. */
function codes(source: string): string[] {
  return allErrors(compile(source, "java")).map((error) => error.code);
}

/** "CODE: message" for the errors of a program whose main holds `body`. */
function bodyErrors(body: string, methods = ""): string[] {
  return errors(inMain(body, methods));
}

/** Compiles and runs a Java program that must compile without errors. */
function run(source: string, options: RunOptions = {}): RunResult {
  const result = compile(source, "java", { run: true, ...options });
  expect(allErrors(result).map(formatDiagnostic)).toEqual([]);
  return result.run!;
}

/** The output of main's `body`. */
function output(body: string, stdin = "", methods = ""): string {
  const result = run(inMain(body, methods), { stdin });
  expect(result.errors).toEqual([]);
  return result.stdout;
}

/** TAC lines of main's `body` (without `func main:` and `end func`). */
function mainTac(body: string): string[] {
  const result = compile(inMain(body), "java");
  expect(allErrors(result).map(formatDiagnostic)).toEqual([]);
  return printTac(result.tac ?? [])
    .split("\n")
    .slice(1, -1);
}

/** The AST of main's body. */
function mainAst(result: CompilationResult): string {
  const main = result.ast!.statements.flatMap((statement) =>
    statement.kind === "ClassDecl" ? statement.methods : [],
  );
  const body = main.find((method) => method.name === "main")?.body;
  if (body === undefined) throw new Error("expected main");
  return printAst(body);
}

// -----------------------------------------------------------------------------
// Lexer
// -----------------------------------------------------------------------------

describe("Java lexer", () => {
  it("scans '.' as DOT in Java only", () => {
    const types = (source: string, language: "java" | "c") =>
      tokenize(source, language)
        .tokens.filter((token) => token.type !== "EOF")
        .map((token) => token.type);
    expect(types("System.out.println(a.length)", "java")).toEqual([
      "IDENTIFIER",
      "DOT",
      "IDENTIFIER",
      "DOT",
      "IDENTIFIER",
      "LPAREN",
      "IDENTIFIER",
      "DOT",
      "IDENTIFIER",
      "RPAREN",
    ]);
    expect(types("2.5", "java")).toEqual(["FLOAT_LITERAL"]);
    expect(tokenize("a.b", "c").errors.map((error) => error.code)).toEqual(["LEX001"]);
  });

  it("spells the boolean type 'boolean'", () => {
    expect(tokenize("boolean bool", "java").tokens.map((token) => token.type)).toEqual([
      "KW_BOOL",
      "IDENTIFIER",
      "EOF",
    ]);
  });
});

// -----------------------------------------------------------------------------
// Parser: program form
// -----------------------------------------------------------------------------

describe("Java parser: imports, class and methods", () => {
  it("builds Import, ClassDecl and static methods with their modifiers", () => {
    const source =
      "import java.util.Scanner;\npublic class Main {\n  static int sq(int x) { return x * x; }\n  public static void main(String[] args) { }\n}";
    const result = compile(source, "java");
    expect(allErrors(result)).toEqual([]);
    expect(printAst(result.ast!)).toBe(
      [
        "Program",
        "├── Import java.util.Scanner [line 1]",
        "└── ClassDecl (Main) [line 2]",
        "    ├── FunctionDecl (static int sq) [line 3]",
        "    │   ├── Param (int x)",
        "    │   └── Body: Block",
        "    │       └── Return [line 3]",
        "    │           └── Value: BinaryOp (*)",
        "    │               ├── Identifier x",
        "    │               └── Identifier x",
        "    └── FunctionDecl (public static void main(String[] args)) [line 4]",
        "        └── Body: Block",
      ].join("\n"),
    );
  });

  it("accepts import java.util.*, a class without public, and private methods", () => {
    const source =
      "import java.util.*;\nclass Main {\n  private static void f() { }\n  public static void main(String[] args) { f(); Main.f(); }\n}";
    expect(errors(source)).toEqual([]);
  });

  it("records the Java rules in the parse trace", () => {
    const rules = compile(
      inMain("Scanner sc = new Scanner(System.in);\nint x = sc.nextInt();\nSystem.out.println(x);"),
      "java",
    ).parseTrace.map((entry) => entry.rule);
    expect(rules).toEqual(
      expect.arrayContaining([
        "importDecl",
        "classDecl",
        "functionDef",
        "scannerDecl",
        "memberAccess",
        "printStatement",
      ]),
    );
  });

  it.each([
    [
      "public class Foo { public static void main(String[] args) { } }",
      "SYN013: The class must be named Main (the file is Main.java), not 'Foo'",
    ],
    [
      "int x = 1;\npublic class Main { public static void main(String[] args) { } }",
      "SYN013: Unexpected 'int': Java code must be inside 'public class Main { ... }'",
    ],
    ["public klass Main { }", "SYN013: Expected 'class' to start the class but found 'klass'"],
    [
      "public class Main { int; public static void main(String[] args) { } }",
      "UNS001: Fields (variables declared outside methods) are not supported in this compiler (Java mode): declare variables inside a method such as main",
    ],
    [
      "public class Main { x = 1; public static void main(String[] args) { } }",
      "SYN013: Expected a method such as 'static int f() { ... }' in class Main but found 'x'",
    ],
    [
      "public class Main { public static void main(String[] args) { }",
      "SYN003: Expected '}' to close class Main but found end of input",
    ],
    [
      "public class Main { public static void main(String[] args, int n) { } }",
      "SYN007: main takes only the parameter String[] args",
    ],
    ["}", "SYN005: Unexpected '}' without a matching '{'"],
    [
      "import java.util;\npublic class Main { public static void main(String[] args) { } }",
      "UNS001: The import java.util is not supported in this compiler (Java mode): only import java.util.Scanner; can be used",
    ],
  ])("program-form error: %j", (source, message) => {
    expect(errors(source)[0]).toBe(message);
  });

  it.each([
    [
      "public class Main { public static void main(String[] args) { } }\npublic class B { }",
      "More than one class is not supported in this compiler (Java mode): put every method inside class Main",
    ],
    [
      "public class Main { public void f() { } public static void main(String[] args) { } }",
      "Instance methods (methods without 'static') are not supported in this compiler (Java mode): declare the method static",
    ],
    [
      "public class Main { class Inner { } public static void main(String[] args) { } }",
      "Nested classes are not supported in this compiler (Java mode)",
    ],
    [
      "public class Main extends Base { public static void main(String[] args) { } }",
      "Inheritance (extends, implements) is not supported in this compiler (Java mode)",
    ],
    [
      "public class Main { static void f(String s) { } public static void main(String[] args) { } }",
      "String parameters are not supported in this compiler (Java mode): only main(String[] args) has one",
    ],
    [
      "public class Main { static void f(int[] a) { } public static void main(String[] args) { } }",
      "Array parameters are not supported in this compiler (Java mode)",
    ],
    [
      "import java.util.List;\npublic class Main { public static void main(String[] args) { } }",
      "The import java.util.List is not supported in this compiler (Java mode): only import java.util.Scanner; can be used",
    ],
    [
      "public class Main { String name; public static void main(String[] args) { } }",
      "String variables are not supported in this compiler (Java mode)",
    ],
  ])("UNS001 in the program form: %j", (source, message) => {
    expect(errors(source)).toEqual([`UNS001: ${message}`]);
  });

  it("skips a broken member and parses the next one", () => {
    const source =
      "public class Main {\n  static void broken( { }\n  static int ok() { return 1; }\n  public static void main(String[] args) { int x = ok(); }\n}";
    expect(codes(source)).toEqual(["SYN007"]);
  });
});

// -----------------------------------------------------------------------------
// Parser: statements
// -----------------------------------------------------------------------------

describe("Java parser: print, Scanner, final and arrays", () => {
  it("builds Output, ScannerDecl, ScannerRead, final VarDecl, ArrayDecl and ArrayLength nodes", () => {
    const result = compile(
      inMain(
        'Scanner sc = new Scanner(System.in);\nfinal int n = sc.nextInt();\nint[] a = new int[3];\nSystem.out.println("n=" + n + a.length);',
      ),
      "java",
    );
    expect(allErrors(result)).toEqual([]);
    expect(mainAst(result)).toBe(
      [
        "Block",
        "├── ScannerDecl (sc) [line 4]",
        "├── VarDecl (final int n) [line 5]",
        "│   └── Initializer: ScannerRead (sc.nextInt())",
        "├── ArrayDecl (int a[3]) [line 6]",
        "└── Output (System.out.println) [line 7]",
        '    ├── StringLiteral "n="',
        "    ├── Value",
        "    │   └── Identifier n",
        "    ├── Value",
        "    │   └── ArrayLength (a.length)",
        '    └── StringLiteral "\\n"',
      ].join("\n"),
    );
  });

  it("splits a + chain the way Java evaluates it", () => {
    const result = compile(
      inMain('int a = 1, b = 2;\nSystem.out.print(a + b + "|" + a + b);'),
      "java",
    );
    expect(mainAst(result)).toContain(
      [
        "└── Output (System.out.print) [line 5]",
        "    ├── Value",
        "    │   └── BinaryOp (+)",
        "    │       ├── Identifier a",
        "    │       └── Identifier b",
        '    ├── StringLiteral "|"',
        "    ├── Value",
        "    │   └── Identifier a",
        "    └── Value",
        "        └── Identifier b",
      ].join("\n"),
    );
  });

  it("parses array forms: new with a size, a list, and new type[] { list }", () => {
    expect(
      bodyErrors(
        "int[] a = new int[3];\ndouble[] d = {1.5, 2.5};\nchar[] c = new char[] {'a'};\nint b[] = {1}, e[] = new int[2];",
      ),
    ).toEqual([]);
  });

  it.each([
    [
      'System.out.println("a" + 1 - 2);',
      "SYN011: '-' cannot follow a string; put the arithmetic in parentheses, e.g. \"x = \" + (a - b)",
    ],
    [
      'System.out.println("a", 1);',
      "SYN011: System.out.println takes one argument: join the values with +",
    ],
    ["System.out.print();", "SYN011: System.out.print needs a value to print"],
    ["System.out.println(1;", "SYN002: Expected ')' to close System.out.println( but found ';'"],
    ["System.out.println(1)", "SYN001: Expected ';' after System.out.println(...) but found '}'"],
    [
      "Scanner sc = new Scanner();",
      "SYN011: Expected '= new Scanner(System.in)' to create Scanner 'sc' but found ')'",
    ],
    ["final x = 1;", "SYN007: Expected a type after 'final' but found 'x'"],
    [
      "int[] a;",
      "SYN010: Array 'a' needs a size: int[] a = new int[10]; or a list such as {1, 2, 3}",
    ],
    [
      "boolean[] a = 5;",
      "SYN010: Expected '{' to start the initializer list of array 'a' but found '5'",
    ],
    [
      "int[] a = new double[3];",
      "SYN010: Array 'a' of type int[] must be created with new int[...], not new double[...]",
    ],
    ["int[] a = new x[3];", "SYN010: Expected 'int' after 'new' for array 'a' but found 'x'"],
    [
      "int a[5];",
      "SYN010: In Java the size of an array goes after new, e.g. int[] a = new int[5];",
    ],
  ])("syntax error: %s", (body, message) => {
    expect(bodyErrors(body)[0]).toBe(message);
  });

  it.each([
    [
      "String s = sc.nextLine();",
      "String variables are not supported in this compiler (Java mode)",
    ],
    [
      "Scanner sc = new Scanner(System.in);\nint x = sc.nextLine();",
      "The Scanner method nextLine() is not supported in this compiler (Java mode): use nextInt(), nextDouble(), nextFloat() or nextBoolean()",
    ],
    [
      "int x = Math.max(1, 2);",
      "The Math class (Math.max, Math.sqrt, ...) is not supported in this compiler (Java mode)",
    ],
    [
      "Object o = 1;",
      "The type 'Object' is not supported in this compiler (Java mode): use int, double, float, char or boolean",
    ],
    [
      "System.err.println(1);",
      "System.err is not supported in this compiler (Java mode): print with System.out",
    ],
    [
      "int x = System.in;",
      "System.in inside an expression is not supported in this compiler (Java mode): call System.out.println as a statement of its own",
    ],
    [
      "System.in.read();",
      "System.in outside new Scanner(System.in) is not supported in this compiler (Java mode): print with System.out",
    ],
    [
      'System.out.printf("%d", 1);',
      "System.out.printf is not supported in this compiler (Java mode): use System.out.print and System.out.println",
    ],
    [
      "int x = 1;\nint y = x.foo;",
      "Fields and methods of objects ('x.foo') are not supported in this compiler (Java mode): only array.length, Scanner methods and Main.method() use '.'",
    ],
    [
      "final int x;",
      "final variables without an initializer are not supported in this compiler (Java mode): give 'x' its value in the declaration",
    ],
    [
      "int n = 3;\nint[] a = new int[n];",
      "Variable-length arrays (the size must be an integer literal) are not supported in this compiler (Java mode)",
    ],
    [
      "int[][] g = new int[2][2];",
      "Multi-dimensional arrays are not supported in this compiler (Java mode)",
    ],
    [
      "int[] g = new int[2][2];",
      "Multi-dimensional arrays are not supported in this compiler (Java mode)",
    ],
    ["long big = 1;", "The type 'long' is not supported in this compiler (Java mode)"],
    [
      "int x = (int) 2.5;",
      "Casts are not supported in this compiler (Java mode): write 1.0 * x to get a double",
    ],
    ["int x = null;", "The value 'null' is not supported in this compiler (Java mode)"],
  ])("UNS001: %s", (body, message) => {
    expect(bodyErrors(body)).toEqual([`UNS001: ${message}`]);
  });

  it("reports an unsupported Scanner method used as a statement", () => {
    expect(codes(inMain("Scanner sc = new Scanner(System.in);\nsc.close();"))).toEqual(["UNS001"]);
  });
});

// -----------------------------------------------------------------------------
// Semantic rules
// -----------------------------------------------------------------------------

describe("Java semantic rules", () => {
  it("SEM017: Scanner needs import java.util.Scanner, reported once", () => {
    const source =
      "public class Main { public static void main(String[] args) { Scanner a = new Scanner(System.in); Scanner b = new Scanner(System.in); } }";
    expect(errors(source)).toEqual([
      "SEM017: 'Scanner' needs import java.util.Scanner; at the top of the file",
    ]);
  });

  it("checks Scanner reads: declared, really a Scanner, not redeclared", () => {
    expect(bodyErrors("int x = in.nextInt();")).toEqual([
      "SEM001: Scanner 'in' is used but never declared",
    ]);
    expect(bodyErrors("int in = 1;\nint x = in.nextInt();")).toEqual([
      "SEM004: 'in' is not a Scanner, so it has no method nextInt()",
    ]);
    expect(
      bodyErrors("Scanner sc = new Scanner(System.in);\nScanner sc = new Scanner(System.in);"),
    ).toEqual(["SEM002: Scanner 'sc' is already declared in this method"]);
    expect(
      bodyErrors(
        "int x = sc.nextInt();",
        "static void f() { Scanner sc = new Scanner(System.in); }\n",
      ),
    ).toEqual(["SEM001: Scanner 'sc' is used but never declared"]);
  });

  it("types each Scanner method", () => {
    const body =
      "Scanner sc = new Scanner(System.in);\nint i = sc.nextDouble();\nboolean b = sc.nextInt();\nfloat f = sc.nextFloat();\ndouble d = sc.nextFloat();";
    expect(bodyErrors(body)).toEqual([
      "SEM005: Cannot assign 'double' to variable 'i' of type 'int'",
      "SEM005: Cannot assign 'int' to variable 'b' of type 'boolean'",
    ]);
  });

  it("a Scanner read used as a statement is not an unused result", () => {
    const result = compile(inMain("Scanner sc = new Scanner(System.in);\nsc.nextInt();"), "java");
    expect(result.semanticWarnings).toEqual([]);
  });

  it("SEM014: only an array has a length", () => {
    expect(bodyErrors("int n = 3;\nint m = n.length;")).toEqual([
      "SEM014: 'n' is not an array, so it has no length",
    ]);
    expect(codes(inMain("int m = z.length;"))).toEqual(["SEM001"]);
  });

  it("SEM020: a final variable cannot be assigned again", () => {
    expect(bodyErrors("final int x = 1;\nx = 2;\nx++;\nx += 1;\nint y = x = 3;")).toEqual([
      "SEM020: Cannot assign a value to final variable 'x'",
      "SEM020: Cannot assign a value to final variable 'x'",
      "SEM020: Cannot assign a value to final variable 'x'",
      "SEM020: Cannot assign a value to final variable 'x'",
    ]);
    expect(
      bodyErrors("final int a = 1, b = a + 1;\nfinal double[] d = {1.0};\nd[0] = 2.0;"),
    ).toEqual([]);
  });

  it("shows final variables in the symbol table", () => {
    const result = compile(inMain("final int x = 1;"), "java");
    const entry = result.symbolTable.scopes
      .flatMap((scope) => scope.entries)
      .find((e) => e.name === "x");
    expect(entry?.isFinal).toBe(true);
  });

  it("SEM018: System.out cannot print a void value", () => {
    expect(bodyErrors('System.out.println("v=" + f());', "static void f() { }\n")).toEqual([
      "SEM018: System.out.println cannot print a value of type 'void' (item 1)",
    ]);
  });

  it("SEM019: main must be public static void main(String[] args)", () => {
    expect(errors("public class Main { static void f() { } }")).toEqual([
      "SEM019: A Java program needs a main method, e.g. public static void main(String[] args) { ... }",
    ]);
    expect(errors("public class Main { static int main(String[] args) { return 0; } }")).toEqual([
      "SEM019: main must be declared public static void main(String[] args): it returns 'int', not void, it is not public",
    ]);
    expect(errors("public class Main { public static void main() { } }")).toEqual([
      "SEM019: main must be declared public static void main(String[] args): it has no String[] args parameter",
    ]);
  });

  it("keeps Java's strict types", () => {
    expect(
      bodyErrors("char c = 65;\nint x = 2.5;\nif (1) { }\nboolean b = true;\nint y = b + 1;"),
    ).toEqual([
      "SEM005: Cannot assign 'int' to variable 'c' of type 'char'",
      "SEM005: Cannot assign 'double' to variable 'x' of type 'int'",
      "SEM006: Condition of 'if' must be 'boolean' but found 'int'",
      "SEM004: Operator '+' cannot be applied to 'boolean' and 'int'",
    ]);
  });

  it("adds the Java rows to the checklist", () => {
    const rows = compile(inMain(""), "java").checklist.map((check) => check.rule);
    expect(rows).toEqual(
      expect.arrayContaining(["Required imports", "Entry point", "Final variables"]),
    );
  });
});

// -----------------------------------------------------------------------------
// TAC
// -----------------------------------------------------------------------------

describe("Java TAC", () => {
  it("prints with %v, reads into temporaries, and folds a.length", () => {
    expect(
      mainTac(
        'Scanner sc = new Scanner(System.in);\nint n = sc.nextInt();\nint[] a = {4, 5};\nSystem.out.println("n=" + n + " len=" + a.length);',
      ),
    ).toEqual([
      "read t1",
      "n = t1",
      "array a[2]",
      "a[0] = 4",
      "a[1] = 5",
      'print "n=%v len=%v\\n", n, 2',
    ]);
  });

  it("generates every method of the class as a function", () => {
    const result = compile(inMain("f();", "static void f() { }\n"), "java");
    expect(printTac(result.tac ?? [])).toBe("func f:\nend func\nfunc main:\ncall f, 0\nend func");
  });
});

// -----------------------------------------------------------------------------
// VM
// -----------------------------------------------------------------------------

describe("formatJava (Java's String.valueOf)", () => {
  it.each([
    [0, "0.0"],
    [-0, "-0.0"],
    [3, "3.0"],
    [2.5, "2.5"],
    [1 / 3, "0.3333333333333333"],
    [0.001, "0.001"],
    [0.0001, "1.0E-4"],
    [1234567.5, "1234567.5"],
    [1e7, "1.0E7"],
    [1.5e-5, "1.5E-5"],
    [-2.5e10, "-2.5E10"],
    [Infinity, "Infinity"],
    [-Infinity, "-Infinity"],
    [Number.NaN, "NaN"],
  ])("formatJavaDouble(%d) is %j", (value, text) => {
    expect(formatJavaDouble(value)).toBe(text);
  });

  it("formats each type like System.out", () => {
    expect(formatJava({ kind: "int", value: -7 })).toBe("-7");
    expect(formatJava({ kind: "char", value: 65 })).toBe("A");
    expect(formatJava({ kind: "bool", value: true })).toBe("true");
    expect(formatJava({ kind: "float", value: 2 })).toBe("2.0");
  });
});

describe("Java programs on the VM", () => {
  it("hello world", () => {
    const source =
      'public class Main {\n  public static void main(String[] args) {\n    System.out.println("Hello, World!");\n  }\n}';
    expect(run(source)).toEqual({ stdout: "Hello, World!\n", errors: [], steps: 3 });
  });

  it("prints values and + chains like Java", () => {
    expect(
      output(
        'int a = 5;\ndouble d = 2.0;\nSystem.out.println("a = " + a + ", d = " + d + ", ok = " + (a > 2));\n' +
          'System.out.println(a + 1 + " then " + a + 1);\n' +
          "System.out.print('x');\nSystem.out.print(' ');\nSystem.out.println(1.0 / 3);\n" +
          'System.out.println();\nSystem.out.println(7 / 2 + " " + 7 % 3 + " " + 7.5 % 2 + " " + 10000000.0);',
      ),
    ).toBe("a = 5, d = 2.0, ok = true\n6 then 51\nx 0.3333333333333333\n\n3 1 1.5 1.0E7\n");
  });

  it("reads with every Scanner method", () => {
    expect(
      output(
        'Scanner sc = new Scanner(System.in);\nint i = sc.nextInt();\ndouble d = sc.nextDouble();\nfloat f = sc.nextFloat();\nboolean b = sc.nextBoolean();\nSystem.out.println(i + " " + d + " " + f + " " + b);',
        "-4 2.5\n3 false",
      ),
    ).toBe("-4 2.5 3.0 false\n");
  });

  it("arrays: length, element input and sums", () => {
    expect(
      output(
        'Scanner sc = new Scanner(System.in);\nint[] a = new int[4];\nint sum = 0;\nfor (int i = 0; i < a.length; i++) {\n  a[i] = sc.nextInt();\n  sum += a[i];\n}\nSystem.out.println("sum = " + sum);',
        "1 2 3 4",
      ),
    ).toBe("sum = 10\n");
  });

  it("recursion with static methods, called plainly or as Main.f", () => {
    const methods =
      "static int fact(int n) {\n  if (n <= 1) return 1;\n  return n * fact(n - 1);\n}\n";
    expect(output('System.out.println(fact(5) + " " + Main.fact(6));', "", methods)).toBe(
      "120 720\n",
    );
  });

  it("runtime errors keep the output printed before them", () => {
    const result = run(
      inMain('int z = 0;\nSystem.out.println("before");\nSystem.out.println(5 / z);'),
    );
    expect(result.stdout).toBe("before\n");
    expect(result.errors).toEqual([{ message: "Division by zero", line: 6 }]);
    const input = run(inMain("Scanner sc = new Scanner(System.in);\nint n = sc.nextInt();"), {
      stdin: "x",
    });
    expect(input.errors.map((error) => error.message)).toEqual([
      "Invalid input 'x': expected an int value for 'sc.nextInt()'",
    ]);
  });
});
