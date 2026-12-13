/**
 * C++ mode (stage 6): `<<`, `>>` and `::` in the lexer; `using namespace
 * std;`, cout, cin, endl and the unsupported C++ features in the parser;
 * <iostream>, namespace std and main in the semantic analyzer; the TAC for
 * cout/cin; and C++ programs run on the VM with cout's default formats.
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
  type Language,
  type RunOptions,
  type RunResult,
} from "../../src/compiler/index";
import { formatCout, formatGeneral } from "../../src/compiler/vm/format";

/** The two lines every test program starts with. */
const HEADER = "#include <iostream>\nusing namespace std;\n";

/** Token [type, lexeme] pairs without EOF. */
function tokens(source: string, language: Language = "cpp"): [string, string][] {
  return tokenize(source, language)
    .tokens.filter((token) => token.type !== "EOF")
    .map((token) => [token.type, token.lexeme]);
}

/** "CODE: message" for every error of every phase. */
function errors(source: string): string[] {
  return allErrors(compile(source, "cpp")).map((error) => `${error.code}: ${error.message}`);
}

/** Error codes of every phase. */
function codes(source: string): string[] {
  return allErrors(compile(source, "cpp")).map((error) => error.code);
}

/** A C++ program: <iostream>, namespace std, then main with `body` (body starts on line 4). */
function inMain(body: string, definitions = ""): string {
  return `${HEADER}${definitions}int main() {\n${body}\n  return 0;\n}`;
}

/** "CODE: message" for every error of a program whose main holds `body`. */
function bodyErrors(body: string): string[] {
  return errors(inMain(body));
}

/** Compiles and runs a C++ program that must compile without errors. */
function run(source: string, options: RunOptions = {}): RunResult {
  const result = compile(source, "cpp", { run: true, ...options });
  expect(allErrors(result).map(formatDiagnostic)).toEqual([]);
  return result.run!;
}

/** The output of main's `body`. */
function output(body: string, stdin = "", definitions = ""): string {
  const result = run(inMain(body, definitions), { stdin });
  expect(result.errors).toEqual([]);
  return result.stdout;
}

/** TAC lines of main's `body` (without `func main:`, `return 0` and `end func`). */
function mainTac(body: string): string[] {
  const result = compile(inMain(body), "cpp");
  expect(allErrors(result).map(formatDiagnostic)).toEqual([]);
  return printTac(result.tac ?? [])
    .split("\n")
    .slice(1, -2);
}

/** The AST of main's body. */
function mainAst(result: CompilationResult): string {
  const main = result.ast!.statements.find((statement) => statement.kind === "FunctionDecl");
  if (main?.kind !== "FunctionDecl") throw new Error("expected main");
  return printAst(main.body);
}

// -----------------------------------------------------------------------------
// Lexer
// -----------------------------------------------------------------------------

describe("C++ lexer", () => {
  it("scans << >> and :: in C++ only", () => {
    expect(tokens("a << b >> c :: d")).toEqual([
      ["IDENTIFIER", "a"],
      ["LSHIFT", "<<"],
      ["IDENTIFIER", "b"],
      ["RSHIFT", ">>"],
      ["IDENTIFIER", "c"],
      ["SCOPE", "::"],
      ["IDENTIFIER", "d"],
    ]);
    expect(tokens("a << b", "c")).toEqual([
      ["IDENTIFIER", "a"],
      ["LT", "<"],
      ["LT", "<"],
      ["IDENTIFIER", "b"],
    ]);
  });

  it("keeps <= >= and a single ':' apart from the new operators", () => {
    expect(tokens("a <= b >= c : d").map(([type]) => type)).toEqual([
      "IDENTIFIER",
      "LE",
      "IDENTIFIER",
      "GE",
      "IDENTIFIER",
      "ERROR",
      "IDENTIFIER",
    ]);
    expect(tokenize("int x = 1 : 2;", "cpp").errors.map((error) => error.message)).toEqual([
      "Invalid character ':'",
    ]);
  });

  it("scans #include lines and string literals like C", () => {
    expect(tokens('#include <iostream>\ncout << "hi\\n";').slice(0, 4)).toEqual([
      ["DIRECTIVE", "#include <iostream>"],
      ["IDENTIFIER", "cout"],
      ["LSHIFT", "<<"],
      ["STRING_LITERAL", '"hi\\n"'],
    ]);
  });
});

// -----------------------------------------------------------------------------
// Parser
// -----------------------------------------------------------------------------

describe("C++ parser: using, cout and cin", () => {
  it("builds Include, Using, Output and Input nodes", () => {
    const source = `${HEADER}int main() {\n  int a; double d;\n  cin >> a >> d;\n  cout << "a=" << a << ' ' << d * 2 << endl;\n}`;
    const result = compile(source, "cpp");
    expect(allErrors(result)).toEqual([]);
    const ast = printAst(result.ast!);
    expect(ast).toContain("├── Include <iostream> [line 1]\n├── Using namespace std [line 2]");
    expect(mainAst(result)).toContain(
      [
        "├── Input (cin) [line 5]",
        "│   ├── InputTarget",
        "│   │   └── Identifier a",
        "│   └── InputTarget",
        "│       └── Identifier d",
        "└── Output (cout) [line 6]",
        '    ├── StringLiteral "a="',
        "    ├── Value",
        "    │   └── Identifier a",
        "    ├── Value",
        "    │   └── CharLiteral ' '",
        "    ├── Value",
        "    │   └── BinaryOp (*)",
        "    │       ├── Identifier d",
        "    │       └── IntLiteral 2",
        '    └── StringLiteral "\\n"',
      ].join("\n"),
    );
  });

  it("accepts the std:: prefix on cout, cin and endl", () => {
    const source =
      "#include <iostream>\nint main() {\n  int x;\n  std::cin >> x;\n  std::cout << x << std::endl;\n}";
    const result = compile(source, "cpp");
    expect(allErrors(result)).toEqual([]);
    expect(mainAst(result)).toContain("Input (std::cin) [line 4]");
    expect(mainAst(result)).toContain("Output (std::cout) [line 5]");
  });

  it("reads into array elements and prints comparisons in parentheses", () => {
    expect(bodyErrors("  int a[3];\n  cin >> a[0] >> a[1 + 1];\n  cout << (a[0] < a[2]);")).toEqual(
      [],
    );
  });

  it("records the new rules in the parse trace", () => {
    const rules = compile(inMain("  int x;\n  cin >> x;\n  cout << x;"), "cpp").parseTrace.map(
      (entry) => entry.rule,
    );
    expect(rules).toEqual(
      expect.arrayContaining(["directive", "usingDirective", "coutStatement", "cinStatement"]),
    );
  });

  it.each([
    ["  cout 1;", "SYN011: Expected '<<' after cout but found '1'"],
    ["  int x;\n  cin << x;", "SYN011: Expected '>>' after cin but found '<<'"],
    ["  cin >> 5;", "SYN011: cin >> needs a variable or an array element but found '5'"],
    [
      "  int x;\n  cin >> x return 0;",
      "SYN001: Expected ';' after cin statement but found 'return'",
    ],
    ["  cout << 1 < 2;", "SYN001: Expected ';' after cout statement but found '<'"],
    ["  cout << ;", "SYN004: Expected an expression but found ';'"],
    ['  cout << "a" + 1;', "SYN001: Expected ';' after cout statement but found '+'"],
    [
      "  int a[2];\n  cin >> a[0;",
      "SYN010: Expected ']' to close the index of array 'a' but found ';'",
    ],
    [
      "  using namespace std;",
      "SYN012: 'using namespace std;' must be at the top level of the file, not inside a function or block",
    ],
    [
      "#include <iostream>",
      "SYN012: A preprocessor line such as #include must be at the top level of the file, not inside a function or block",
    ],
  ])("syntax error: %s", (body, message) => {
    expect(bodyErrors(body)[0]).toBe(message);
  });

  it("recovers after a broken cout and reports the next error too", () => {
    expect(codes(inMain("  cout 1;\n  cin >> 2;\n  int ok = 1;"))).toEqual(["SYN011", "SYN011"]);
  });
});

describe("C++ parser: program form and unsupported features", () => {
  it.each([
    ["  string s;", "The type 'string' is not supported in this compiler (C++ mode)"],
    [
      "  std::string s;",
      "The name std::string is not supported in this compiler (C++ mode): only std::cout, std::cin and std::endl are",
    ],
    ["  vector<int> v;", "The type 'vector' is not supported in this compiler (C++ mode)"],
    ["  vector<vector<int>> v;", "The type 'vector' is not supported in this compiler (C++ mode)"],
    ["  vector<int v;", "The type 'vector' is not supported in this compiler (C++ mode)"],
    [
      '  printf("hi");',
      "printf in C++ mode (use cout) is not supported in this compiler (C++ mode)",
    ],
    ["  cerr << 1;", "The stream 'cerr' (use cout) is not supported in this compiler (C++ mode)"],
    ["  int x = 1;\n  int& r = x;", "References are not supported in this compiler (C++ mode)"],
    ["  int x = 1;\n  int* p;", "Pointers are not supported in this compiler (C++ mode)"],
    [
      "  int x = 1 << 2;",
      "The shift operators '<<' and '>>' in expressions are not supported in this compiler (C++ mode): they can only follow cout and cin",
    ],
    [
      "  int x = 8 >> 1;",
      "The shift operators '<<' and '>>' in expressions are not supported in this compiler (C++ mode): they can only follow cout and cin",
    ],
    [
      "  int x = endl;",
      "endl inside an expression is not supported in this compiler (C++ mode): use cout and cin only as statements of their own",
    ],
    [
      "  double d = (double) 7;",
      "Casts are not supported in this compiler (C++ mode): write 1.0 * x to get a double",
    ],
    [
      '  int s = "a";',
      "String values are not supported in this compiler (C++ mode): a string literal can only be printed",
    ],
  ])("UNS001: %s", (body, message) => {
    expect(bodyErrors(body)).toEqual([`UNS001: ${message}`]);
  });

  it.each([
    ["class A { };\n", "Classes are not supported in this compiler (C++ mode)"],
    ["void f(int& r) { }\n", "References are not supported in this compiler (C++ mode)"],
    [
      "int g = 1;\n",
      "Global variables are not supported in this compiler (C++ mode): declare variables inside a function such as main",
    ],
  ])("UNS001 at the top level: %j", (definitions, message) => {
    expect(errors(inMain("", definitions))).toEqual([`UNS001: ${message}`]);
  });

  it("reports an unsupported word that starts the statement right after a recovered error", () => {
    expect(
      codes(inMain("  int x = 1;\n  int& r = x;\n  string s;\n  vector<int> v;\n  int ok = 2;")),
    ).toEqual(["UNS001", "UNS001", "UNS001"]);
  });

  it("keeps '(' type ')' a plain syntax error in mini", () => {
    expect(compile("int x = (int) 2;", "mini").syntaxErrors.map((error) => error.code)).toEqual([
      "SYN004",
      "SYN007",
    ]);
  });

  it("rejects other headers and other using forms", () => {
    expect(errors("#include <vector>\nusing namespace std;\nint main() { return 0; }")).toEqual([
      "UNS001: The header <vector> is not supported in this compiler (C++ mode): only <iostream> can be included",
    ]);
    expect(errors("#include <iostream>\nusing namespace foo;\nint main() { return 0; }")).toEqual([
      "UNS001: Namespaces other than std are not supported in this compiler (C++ mode)",
    ]);
    expect(errors("#include <iostream>\nusing std::cout;\nint main() { return 0; }")).toEqual([
      "UNS001: using declarations of single names are not supported in this compiler (C++ mode): write using namespace std; or the prefix std::",
    ]);
  });

  it("asks for main when statements are written outside a function", () => {
    expect(errors(`${HEADER}cout << 1;\nint main() { return 0; }`)[0]).toContain(
      "put them inside int main() { ... }",
    );
  });

  it("keeps cout, cin and endl as ordinary names in C and mini", () => {
    expect(compile("int cout = 1; int cin = cout;", "mini").syntaxErrors).toEqual([]);
    expect(allErrors(compile("int main(void) { int endl = 1; return endl; }", "c"))).toEqual([]);
  });
});

// -----------------------------------------------------------------------------
// Semantic rules
// -----------------------------------------------------------------------------

describe("C++ semantic rules", () => {
  it("SEM017: cout and cin need <iostream>, reported once", () => {
    expect(
      errors("using namespace std;\nint main() { int x; cin >> x; cout << x; return 0; }"),
    ).toEqual(["SEM017: 'cin' needs #include <iostream> at the top of the file"]);
  });

  it("SEM017: unqualified cout, cin and endl need namespace std, reported once", () => {
    expect(errors("#include <iostream>\nint main() { cout << 1; cout << 2; return 0; }")).toEqual([
      "SEM017: 'cout' needs 'using namespace std;' at the top of the file, or the prefix std::",
    ]);
    expect(errors("#include <iostream>\nint main() { std::cout << 1 << endl; return 0; }")).toEqual(
      ["SEM017: 'endl' needs 'using namespace std;' at the top of the file, or the prefix std::"],
    );
    expect(
      errors("#include <iostream>\nint main() { std::cout << 1 << std::endl; return 0; }"),
    ).toEqual([]);
  });

  it("bool, true and false need no header in C++", () => {
    expect(errors("int main() { bool b = true; return 0; }")).toEqual([]);
  });

  it("SEM018: cout cannot print a void value", () => {
    expect(errors(inMain("  cout << 1 << f();", "void f() { }\n"))).toEqual([
      "SEM018: cout cannot print a value of type 'void' (item 2)",
    ]);
  });

  it("SEM001/SEM002: cin targets are checked like assignments", () => {
    expect(codes(inMain("  cin >> y;"))).toEqual(["SEM001"]);
    expect(codes(inMain("  int a[2];\n  cin >> a;"))).not.toEqual([]);
  });

  it("cin counts as an assignment (no SEMW02 afterwards)", () => {
    const result = compile(inMain("  int x;\n  cin >> x;\n  cout << x;"), "cpp");
    expect(result.semanticWarnings).toEqual([]);
  });

  it("SEM019: the program needs int main()", () => {
    expect(errors(`${HEADER}int f() { return 0; }`)).toEqual([
      "SEM019: A C++ program needs a main function, e.g. int main() { ... return 0; }",
    ]);
    expect(errors(`${HEADER}void main() { }`)).toEqual([
      "SEM019: main must return int, not 'void'",
    ]);
    expect(errors(`${HEADER}int main(void) { return 0; }`)).toEqual([]);
  });

  it("main may end without return; other functions may not", () => {
    expect(errors(`${HEADER}int main() { cout << 1; }`)).toEqual([]);
    expect(codes(`${HEADER}int f() { }\nint main() { return f(); }`)).toEqual(["SEM013"]);
  });
});

// -----------------------------------------------------------------------------
// TAC
// -----------------------------------------------------------------------------

describe("C++ TAC: print with default formats, and read", () => {
  it("prints text and values with %v (C++'s default format)", () => {
    expect(mainTac("  int a = 2;\n  cout << \"a=\" << a << ' ' << a * 1.5 << endl;")).toEqual([
      "a = 2",
      "t1 = a * 1.5",
      "print \"a=%v%v%v\\n\", a, ' ', t1",
    ]);
  });

  it("escapes '%' in the text so it is never read as a conversion", () => {
    expect(mainTac('  cout << "100%" << endl;')).toEqual(['print "100%%\\n"']);
  });

  it("reads variables and array elements", () => {
    expect(mainTac("  int n; int a[2];\n  cin >> n >> a[n];")).toEqual([
      "array a[2]",
      "read n",
      "read t1",
      "a[n] = t1",
    ]);
  });
});

// -----------------------------------------------------------------------------
// VM
// -----------------------------------------------------------------------------

describe("formatGeneral and formatCout (C++'s default output format)", () => {
  it.each([
    [0, "0"],
    [2, "2"],
    [-2.5, "-2.5"],
    [1 / 3, "0.333333"],
    [123456, "123456"],
    [1234567, "1.23457e+06"],
    [1e7, "1e+07"],
    [0.0001, "0.0001"],
    [0.00001, "1e-05"],
    [3.14159265, "3.14159"],
    [999999.5, "1e+06"],
    [1e100, "1e+100"],
  ])("formatGeneral(%d, 6) is %j", (value, text) => {
    expect(formatGeneral(value, 6)).toBe(text);
  });

  it("formats each type like cout", () => {
    expect(formatCout({ kind: "int", value: -7 })).toBe("-7");
    expect(formatCout({ kind: "char", value: 65 })).toBe("A");
    expect(formatCout({ kind: "bool", value: true })).toBe("1");
    expect(formatCout({ kind: "bool", value: false })).toBe("0");
    expect(formatCout({ kind: "float", value: 2.5 })).toBe("2.5");
    expect(formatCout({ kind: "float", value: Infinity })).toBe("inf");
    expect(formatCout({ kind: "float", value: -Infinity })).toBe("-inf");
    expect(formatCout({ kind: "float", value: Number.NaN })).toBe("nan");
  });
});

describe("C++ programs on the VM", () => {
  it("hello world", () => {
    const result = run(`${HEADER}int main() {\n  cout << "Hello, World!" << endl;\n  return 0;\n}`);
    expect(result).toEqual({ stdout: "Hello, World!\n", errors: [], steps: 3 });
  });

  it("prints int, double, char and bool values in cout's default format", () => {
    expect(
      output(
        "  double d = 2.0;\n  bool ok = 1 < 2;\n" +
          "  cout << 7 / 2 << ' ' << 7 / 2.0 << ' ' << d << ' ' << 1 / 3.0 << '\\n';\n" +
          "  cout << ok << ' ' << false << ' ' << 'x' << ' ' << 10000000.0 << ' ' << d * 3 << endl;",
      ),
    ).toBe("3 3.5 2 0.333333\n1 0 x 1e+07 6\n");
  });

  it("recursion and loops", () => {
    const definitions =
      "int fact(int n) {\n  if (n <= 1) return 1;\n  return n * fact(n - 1);\n}\n";
    expect(
      output(
        "  for (int i = 1; i <= 5; i++) cout << fact(i) << ' ';\n  cout << endl;",
        "",
        definitions,
      ),
    ).toBe("1 2 6 24 120 \n");
  });

  it("input: int, double, char and array elements", () => {
    expect(
      output(
        "  int n; double d; char c; int a[2];\n  cin >> n >> d >> c;\n  cin >> a[0] >> a[1];\n  cout << n << ' ' << d << ' ' << c << ' ' << a[0] + a[1] << endl;",
        " -12 3.75\n   x 4 5",
      ),
    ).toBe("-12 3.75 x 9\n");
  });

  it("input errors stop the program", () => {
    const source = inMain("  int n;\n  cin >> n;\n  cout << n;");
    expect(run(source, { stdin: "" }).errors.map((error) => error.message)).toEqual([
      "Input ended: no int value left to read into 'n'",
    ]);
    expect(run(source, { stdin: "abc" }).errors.map((error) => error.message)).toEqual([
      "Invalid input 'abc': expected an int value for 'n'",
    ]);
  });

  it("runtime errors keep the output printed before them", () => {
    const result = run(inMain('  int z = 0;\n  cout << "before" << endl;\n  cout << 5 / z;'));
    expect(result.stdout).toBe("before\n");
    expect(result.errors).toEqual([{ message: "Division by zero", line: 6 }]);
  });

  it("main without return finishes normally", () => {
    expect(run(`${HEADER}int main() {\n  cout << "x";\n}`)).toEqual({
      stdout: "x",
      errors: [],
      steps: 3, // print, then the implicit return 0
    });
  });
});
