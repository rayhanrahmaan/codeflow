/**
 * C mode (stage 5): string literals, #include lines and '&' in the lexer;
 * printf, scanf, the program form and unsupported features in the parser;
 * headers, format types and main in the semantic analyzer; the TAC for
 * printf/scanf; and C programs run on the VM.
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
import { stringLiteralValue } from "../../src/compiler/lexer/characters";
import { conversionText, parseFormat } from "../../src/compiler/parser/formatString";
import { formatConverted } from "../../src/compiler/vm/format";
import { formatAccepts } from "../../src/compiler/semantic/formatRules";
import type { FormatConversion } from "../../src/compiler/ast/astTypes";

/** Token [type, lexeme] pairs without EOF. */
function tokens(source: string, language: Language = "c"): [string, string][] {
  return tokenize(source, language)
    .tokens.filter((token) => token.type !== "EOF")
    .map((token) => [token.type, token.lexeme]);
}

/** "CODE: message" for every error of every phase. */
function errors(source: string): string[] {
  return allErrors(compile(source, "c")).map((error) => `${error.code}: ${error.message}`);
}

/** Error codes of every phase. */
function codes(source: string): string[] {
  return allErrors(compile(source, "c")).map((error) => error.code);
}

/** A C program: <stdio.h> and <stdbool.h>, then main with `body` (body starts on line 4). */
function inMain(body: string, definitions = ""): string {
  return `#include <stdio.h>\n#include <stdbool.h>\n${definitions}int main(void) {\n${body}\n  return 0;\n}`;
}

/** Compiles and runs a C program that must compile without errors. */
function run(source: string, options: RunOptions = {}): RunResult {
  const result = compile(source, "c", { run: true, ...options });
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
  const result = compile(inMain(body), "c");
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

/** A conversion with defaults. */
function conv(
  specifier: FormatConversion["specifier"],
  extra: Partial<FormatConversion> = {},
): FormatConversion {
  return { specifier, flags: "", width: null, precision: null, ...extra };
}

// -----------------------------------------------------------------------------
// Lexer
// -----------------------------------------------------------------------------

describe("C lexer", () => {
  it("scans string literals with escapes, and decodes them", () => {
    expect(tokens(String.raw`printf("a\tb \"q\" \\ %d\n", x);`)).toEqual([
      ["IDENTIFIER", "printf"],
      ["LPAREN", "("],
      ["STRING_LITERAL", String.raw`"a\tb \"q\" \\ %d\n"`],
      ["COMMA", ","],
      ["IDENTIFIER", "x"],
      ["RPAREN", ")"],
      ["SEMICOLON", ";"],
    ]);
    expect(stringLiteralValue(String.raw`"a\tb \"q\" \\ %d\n\0"`)).toBe('a\tb "q" \\ %d\n\0');
    expect(stringLiteralValue('""')).toBe("");
  });

  it.each([
    ['"abc', 'Unterminated string literal: missing closing "'],
    ['"abc\nx', 'Unterminated string literal: missing closing "'],
    ['"ab\\', 'Unterminated string literal: missing closing "'],
    [String.raw`"a\qb\z"`, String.raw`Unknown escape sequence '\q' in string literal`],
  ])("reports LEX007 for %j", (source, message) => {
    const { errors: lexErrors } = tokenize(source, "c");
    expect(lexErrors.map((error) => [error.code, error.message])).toEqual([["LEX007", message]]);
  });

  it("scans a preprocessor line as one token, up to a comment", () => {
    expect(tokens("#include <stdio.h> // io\nint x;")).toEqual([
      ["DIRECTIVE", "#include <stdio.h> "],
      ["KW_INT", "int"],
      ["IDENTIFIER", "x"],
      ["SEMICOLON", ";"],
    ]);
    expect(tokens("#include<stdbool.h>/* b */")).toEqual([["DIRECTIVE", "#include<stdbool.h>"]]);
  });

  it("scans a single '&' as AMPERSAND in C only", () => {
    expect(tokens("&x && y")).toEqual([
      ["AMPERSAND", "&"],
      ["IDENTIFIER", "x"],
      ["AND", "&&"],
      ["IDENTIFIER", "y"],
    ]);
    expect(tokenize("&x", "java").errors.map((error) => error.code)).toEqual(["LEX002"]);
  });

  it("keeps '\"' and '#' invalid in mini, and '#' invalid in Java", () => {
    expect(tokenize('"hi"', "mini").errors.map((error) => error.code)).toEqual([
      "LEX001",
      "LEX001",
    ]);
    expect(tokenize("#include", "mini").errors.map((error) => error.code)).toEqual(["LEX001"]);
    expect(tokenize("#x", "java").errors.map((error) => error.code)).toEqual(["LEX001"]);
    expect(tokens('"hi"', "java")).toEqual([["STRING_LITERAL", '"hi"']]);
  });
});

// -----------------------------------------------------------------------------
// Format strings
// -----------------------------------------------------------------------------

describe("format strings", () => {
  it("splits text, %% and conversions with flags, width and precision", () => {
    expect(parseFormat("x=%d, %-5s|%05.2f %lf %c 100%% %i")).toEqual({
      ok: true,
      pieces: [
        { kind: "text", text: "x=" },
        { kind: "conversion", conversion: conv("d") },
        { kind: "text", text: ", " },
        { kind: "conversion", conversion: conv("s", { flags: "-", width: 5 }) },
        { kind: "text", text: "|" },
        { kind: "conversion", conversion: conv("f", { flags: "0", width: 5, precision: 2 }) },
        { kind: "text", text: " " },
        { kind: "conversion", conversion: conv("lf") },
        { kind: "text", text: " " },
        { kind: "conversion", conversion: conv("c") },
        { kind: "text", text: " 100% " },
        { kind: "conversion", conversion: conv("i") },
      ],
    });
    expect(parseFormat("%.f")).toEqual({
      ok: true,
      pieces: [{ kind: "conversion", conversion: conv("f", { precision: 0 }) }],
    });
  });

  it("rejects unknown and incomplete conversions", () => {
    expect(parseFormat("%x")).toEqual({
      ok: false,
      message: "The conversion '%x'",
      unsupported: true,
    });
    expect(parseFormat("%ld")).toEqual({
      ok: false,
      message: "The conversion '%ld'",
      unsupported: true,
    });
    expect(parseFormat("%l")).toEqual({
      ok: false,
      message: "The conversion '%l'",
      unsupported: true,
    });
    expect(parseFormat("50%")).toEqual({
      ok: false,
      message: "The format string ends with an incomplete conversion '%'",
      unsupported: false,
    });
  });

  it("writes conversions back as C text", () => {
    expect(conversionText(conv("f", { flags: "-0", width: 8, precision: 3 }))).toBe("%-08.3f");
    expect(conversionText(conv("lf"))).toBe("%lf");
  });
});

// -----------------------------------------------------------------------------
// Parser
// -----------------------------------------------------------------------------

describe("C parser: includes, printf and scanf", () => {
  it("builds Include, Output and Input nodes", () => {
    const result = compile(
      inMain('  int n, a[2];\n  scanf("%d %d", &n, &a[1]);\n  printf("n=%5d %s!\\n", n, "ok");'),
      "c",
    );
    expect(allErrors(result)).toEqual([]);
    expect(result.ast!.statements.slice(0, 2).map((statement) => statement.kind)).toEqual([
      "Include",
      "Include",
    ]);
    expect(printAst(result.ast!).split("\n").slice(1, 3)).toEqual([
      "├── Include <stdio.h> [line 1]",
      "├── Include <stdbool.h> [line 2]",
    ]);
    expect(mainAst(result)).toContain(
      [
        "├── Input (scanf) [line 5]",
        "│   ├── InputTarget (%d)",
        "│   │   └── Identifier n",
        "│   └── InputTarget (%d)",
        "│       └── Index a",
        "│           └── Index: IntLiteral 1",
        "├── Output (printf) [line 6]",
        '│   ├── StringLiteral "n="',
        "│   ├── Value (%5d)",
        "│   │   └── Identifier n",
        '│   └── StringLiteral " ok!\\n"',
      ].join("\n"),
    );
  });

  it("records the new rules in the parse trace", () => {
    const rules = compile(
      inMain('  int x;\n  scanf("%d", &x);\n  printf("%d", x);'),
      "c",
    ).parseTrace.map((entry) => entry.rule);
    expect(rules).toEqual(
      expect.arrayContaining(["directive", "printfStatement", "scanfStatement"]),
    );
  });

  it("pads and cuts a %s string literal at compile time", () => {
    const result = compile(inMain('  printf("[%5s|%-4s|%.2s]", "ab", "c", "xyz");'), "c");
    expect(printTac(result.tac!)).toContain('print "[   ab|c   |xy]"');
  });

  it.each([
    [
      "printf(x);",
      "SYN011: The first argument of printf must be a format string in double quotes but found 'x'",
    ],
    [
      'printf("%d %d", 1);',
      "SYN011: The format of printf has 2 conversion(s) but 1 argument(s) follow it",
    ],
    [
      'printf("hi", 1);',
      "SYN011: The format of printf has 0 conversion(s) but 1 argument(s) follow it",
    ],
    [
      'printf("%d", "x");',
      "SYN011: Argument 1 of printf is a string literal, so its conversion must be %s, not %d",
    ],
    [
      'printf("%s", 5);',
      "UNS001: String variables are not supported in this compiler (C mode): %s can only print a string literal",
    ],
    [
      'printf("%u", 5);',
      "UNS001: The conversion '%u' is not supported in this compiler (C mode): use %d, %i, %f, %lf, %c, %s or %%",
    ],
    ['printf("5%");', "SYN011: The format string ends with an incomplete conversion '%'"],
    [
      'int x; scanf("%d", x);',
      "SYN011: scanf needs the address of a variable: write &x, but found 'x'",
    ],
    ['int x; scanf("%d", &5);', "SYN011: Expected identifier after '&' in scanf but found '5'"],
    [
      'int a[2]; scanf("%d", &a[0);',
      "SYN010: Expected ']' to close the index of array 'a' but found ')'",
    ],
    [
      'int x; scanf("%d %d", &x);',
      "SYN011: The format of scanf has 2 conversion(s) but 1 argument(s) follow it",
    ],
    [
      'int x; scanf("x=%d", &x);',
      'UNS001: Text other than spaces in a scanf format is not supported in this compiler (C mode): write only conversions such as "%d %d"',
    ],
    [
      'char s; scanf("%s", &s);',
      "UNS001: Reading strings with %s is not supported in this compiler (C mode): string variables do not exist in this subset",
    ],
    [
      'int x; scanf("%3d", &x);',
      "UNS001: Widths and flags in scanf conversions are not supported in this compiler (C mode): write a plain %d, %f, %lf or %c",
    ],
    [
      'int k = printf("a");',
      "UNS001: printf inside an expression is not supported in this compiler (C mode): call printf as a statement of its own",
    ],
    ['printf("x" ;', "SYN002: Expected ')' to close the printf call but found ';'"],
    ['printf("x")', "SYN001: Expected ';' after printf but found 'return'"],
  ])("I/O error: %s", (body, message) => {
    expect(errors(inMain(`  ${body}`))[0]).toBe(message);
  });
});

describe("C parser: program form and unsupported features", () => {
  it.each([
    [
      "#include <math.h>\nint main() { return 0; }",
      "UNS001: The header <math.h> is not supported in this compiler (C mode): only <stdio.h> and <stdbool.h> can be included",
    ],
    [
      '#include "my.h"\nint main() { return 0; }',
      "UNS001: The header <my.h> is not supported in this compiler (C mode): only <stdio.h> and <stdbool.h> can be included",
    ],
    [
      "#define N 10\nint main() { return 0; }",
      "UNS001: Preprocessor directives other than #include are not supported in this compiler (C mode): only #include is, but found #define",
    ],
    [
      "#include stdio.h\nint main() { return 0; }",
      "SYN012: Malformed #include: write it as #include <stdio.h>",
    ],
    [
      "#include <>\nint main() { return 0; }",
      "SYN012: Malformed #include: write it as #include <stdio.h>",
    ],
    [
      "int main() {\n#include <stdio.h>\nreturn 0; }",
      "SYN012: A preprocessor line such as #include must be at the top level of the file, not inside a function or block",
    ],
    [
      "int total = 0;\nint main() { return 0; }",
      "UNS001: Global variables are not supported in this compiler (C mode): declare variables inside a function such as main",
    ],
    [
      "x = 1;\nint main() { return 0; }",
      "UNS001: Statements outside functions are not supported in this compiler (C mode): put them inside int main(void) { ... }",
    ],
    ["}\nint main() { return 0; }", "SYN005: Unexpected '}' without a matching '{'"],
    [
      "int add(int a, int b);\nint main() { return 0; }",
      "UNS001: Function prototypes (declarations without a body) are not supported in this compiler (C mode): remove it; a function can be called before its definition",
    ],
    [
      "struct P { int x; };\nint main() { return 0; }",
      "UNS001: Structs are not supported in this compiler (C mode)",
    ],
    [
      "int main() { int *p; return 0; }",
      "UNS001: Pointers are not supported in this compiler (C mode)",
    ],
    [
      "int f(int *p) { return 0; }\nint main() { return 0; }",
      "UNS001: Pointers are not supported in this compiler (C mode)",
    ],
    [
      "int main() { int x = 1; int y = *x; return 0; }",
      "UNS001: Pointers (the '*' dereference operator) are not supported in this compiler (C mode)",
    ],
    [
      "int main() { int x = 1; int y = &x; return 0; }",
      "UNS001: Pointers and the address-of operator '&' are not supported in this compiler (C mode): '&' is only allowed before a variable in scanf",
    ],
    [
      'int main() { char c = "a"; return 0; }',
      "UNS001: String values are not supported in this compiler (C mode): a string literal can only be printed",
    ],
    [
      'int main() { char s[] = "hi"; return 0; }',
      "UNS001: Strings (a char array initialized with a string literal) are not supported in this compiler (C mode)",
    ],
    [
      "int main() { long n = 5; return 0; }",
      "UNS001: The type 'long' is not supported in this compiler (C mode)",
    ],
    [
      "int main() { int n = sizeof(int); return 0; }",
      "UNS001: The 'sizeof' operator is not supported in this compiler (C mode)",
    ],
    [
      "int main() { switch (1) { } return 0; }",
      "UNS001: The 'switch' statement is not supported in this compiler (C mode)",
    ],
    [
      "int main() { int x; x = malloc(4); return 0; }",
      "UNS001: Dynamic memory (malloc, calloc, realloc, free) is not supported in this compiler (C mode)",
    ],
  ])("error: %j", (source, message) => {
    expect(errors(source)[0]).toBe(message);
  });

  it("reports every unsupported top-level item, skipping a struct body as one item", () => {
    const result = compile(
      "#include <stdlib.h>\nint counter = 0;\nstruct P {\n  int x;\n  int y;\n};\nconst int k = 2;\nint main(void) { return 0; }",
      "c",
    );
    expect(result.syntaxErrors.map((error) => `${error.line}:${error.code}`)).toEqual([
      "1:UNS001",
      "2:UNS001",
      "3:UNS001",
      "7:UNS001",
    ]);
    expect(result.ast!.statements.map((statement) => statement.kind)).toEqual(["FunctionDecl"]);
  });

  it("keeps the unsupported words as ordinary names in mini", () => {
    expect(allErrors(compile("int struct = 1; int free = struct;", "mini"))).toEqual([]);
  });
});

// -----------------------------------------------------------------------------
// Semantic
// -----------------------------------------------------------------------------

describe("C semantic rules", () => {
  it("SEM017: printf and scanf need <stdio.h>, reported once", () => {
    expect(errors('int main(void) { int x; scanf("%d", &x); printf("%d", x); return 0; }')).toEqual(
      ["SEM017: 'scanf' needs #include <stdio.h> at the top of the file"],
    );
  });

  it("SEM017: bool, true and false need <stdbool.h>", () => {
    expect(codes("bool f(void) { return 1; }\nint main(void) { return 0; }")).toEqual(["SEM017"]);
    expect(codes("int f(bool b) { return 0; }\nint main(void) { return 0; }")).toEqual(["SEM017"]);
    expect(errors("int main(void) { int x = false; return 0; }")).toEqual([
      "SEM017: 'false' needs #include <stdbool.h> at the top of the file",
    ]);
    expect(codes("#include <stdbool.h>\nint main(void) { bool b = true; return 0; }")).toEqual([]);
    expect(
      codes("int main(void) { return 0; }\n#include <stdbool.h>\nbool g(void) { return true; }"),
    ).toEqual([]);
  });

  it("SEM018: printf conversions must fit their values", () => {
    expect(
      errors(
        inMain(
          '  double d = 1.5; int n = 2;\n  printf("%d %f %c %d\\n", d, n, d, v());',
          "void v(void) { }\n",
        ),
      ),
    ).toEqual([
      "SEM018: printf conversion %d expects an int but argument 1 has type 'double'",
      "SEM018: printf conversion %f expects a float or double but argument 2 has type 'int'",
      "SEM018: printf conversion %c expects a char but argument 3 has type 'double'",
      "SEM018: printf conversion %d expects an int but argument 4 has type 'void'",
    ]);
    expect(
      codes(
        inMain(
          "  char c = 'a'; bool b = true; float f = 1;\n  printf(\"%d %d %c %f %lf %i\", c, b, 65, f, 2.5, c);",
        ),
      ),
    ).toEqual([]);
    expect(codes(inMain('  printf("%d", nope);'))).toEqual(["SEM001"]);
  });

  it("SEM018: scanf conversions must match the variable type exactly", () => {
    expect(
      errors(
        inMain('  int n; char c; float f; double d;\n  scanf("%d %lf %f %c", &c, &f, &d, &n);'),
      ),
    ).toEqual([
      "SEM018: scanf conversion %d reads into an int variable but argument 1 has type 'char'",
      "SEM018: scanf conversion %lf reads into a double variable but argument 2 has type 'float'",
      "SEM018: scanf conversion %f reads into a float variable but argument 3 has type 'double'",
      "SEM018: scanf conversion %c reads into a char variable but argument 4 has type 'int'",
    ]);
    expect(codes(inMain('  int a[2]; scanf("%d", &a);'))).toEqual(["SEM014"]);
    expect(codes(inMain('  scanf("%d", &ghost);'))).toEqual(["SEM001"]);
  });

  it("scanf counts as an assignment (no SEMW02 afterwards)", () => {
    const result = compile(inMain('  int n;\n  scanf("%d", &n);\n  printf("%d", n);'), "c");
    expect(result.semanticWarnings).toEqual([]);
  });

  it("SEM019: the program needs int main(void)", () => {
    expect(errors("int f(void) { return 1; }")).toEqual([
      "SEM019: A C program needs a main function, e.g. int main(void) { ... return 0; }",
    ]);
    expect(compile("int f(void) { return 1; }", "c").semanticErrors[0].line).toBe(1);
    expect(errors("void main(int argc) { }")).toEqual([
      "SEM019: main must return int, not 'void'",
      "SEM019: main must have no parameters in this compiler: write int main(void)",
    ]);
    expect(codes("int main() { return 0; }")).toEqual([]);
  });

  it("main may end without return in C and C++; other functions may not", () => {
    expect(codes("int main(void) { int x = 1; }")).toEqual([]);
    expect(allErrors(compile("int main() { }", "cpp"))).toEqual([]);
    expect(codes("int f(void) { }\nint main(void) { }")).toEqual(["SEM013"]);
    const java =
      "public class Main { static int f() { } public static void main(String[] args) { } }";
    expect(allErrors(compile(java, "java")).map((error) => error.code)).toEqual(["SEM013"]);
  });

  it("adds the program rows to the checklist in C, C++ and Java only", () => {
    const rows = (language: Language) =>
      compile("int main() { return 0; }", language).checklist.map((check) => check.code);
    expect(rows("c")).toEqual(expect.arrayContaining(["SEM017", "SEM018", "SEM019"]));
    expect(rows("cpp")).toEqual(expect.arrayContaining(["SEM017", "SEM018", "SEM019"]));
    expect(rows("java")).toEqual(expect.arrayContaining(["SEM017", "SEM018", "SEM019"]));
    expect(rows("mini")).not.toContain("SEM019");
  });

  it("knows which types each conversion accepts", () => {
    expect(formatAccepts("printf", "s", "int")).toBe(false);
    expect(formatAccepts("scanf", "s", "int")).toBe(false);
    expect(formatAccepts("scanf", "i", "int")).toBe(true);
  });
});

// -----------------------------------------------------------------------------
// TAC
// -----------------------------------------------------------------------------

describe("C TAC: print with a format list, and read", () => {
  it("prints text, escapes and values", () => {
    expect(
      mainTac(String.raw`  int x = 3;
  printf("Hello\t\"C\" \\ 100%%\n");
  printf("x=%d, x*2=%5.1f%c\n", x, x * 2.0, '!');`),
    ).toEqual([
      "x = 3",
      String.raw`print "Hello\t\"C\" \\ 100%%\n"`,
      "t1 = x * 2.0",
      String.raw`print "x=%d, x*2=%5.1f%c\n", x, t1, '!'`,
    ]);
  });

  it("reads variables and array elements", () => {
    expect(
      mainTac('  int n; double d; int a[3]; int i = 1;\n  scanf("%d %lf %d", &n, &d, &a[i + 1]);'),
    ).toEqual(["array a[3]", "i = 1", "read n", "read d", "t1 = i + 1", "read t2", "a[t1] = t2"]);
  });

  it("records the type of each read", () => {
    const result = compile(inMain('  double d; char a[2];\n  scanf("%lf %c", &d, &a[0]);'), "c");
    const reads = (result.tac ?? []).filter((instruction) => instruction.kind === "Read");
    expect(reads.map((read) => (read.kind === "Read" ? read.valueType : ""))).toEqual([
      "double",
      "char",
    ]);
  });

  it("emits no code for #include", () => {
    expect(printTac(compile("#include <stdio.h>\nint main(void) { return 0; }", "c").tac!)).toBe(
      "func main:\nreturn 0\nend func",
    );
  });
});

// -----------------------------------------------------------------------------
// VM
// -----------------------------------------------------------------------------

describe("C programs on the VM", () => {
  it("hello world", () => {
    const result = run(
      '#include <stdio.h>\nint main(void) {\n  printf("Hello, World!\\n");\n  return 0;\n}',
    );
    expect(result).toEqual({ stdout: "Hello, World!\n", errors: [], steps: 3 });
  });

  it("arithmetic: integer division and remainder truncate toward zero", () => {
    expect(output('  printf("%d %d %d %d %.3f\\n", 7 / 2, -7 / 2, -7 % 3, 7 % -3, 7 / 2.0);')).toBe(
      "3 -3 -1 1 3.500\n",
    );
  });

  it("formats with %d %i %f %lf %c, widths, flags and precision", () => {
    expect(
      output(
        "  double pi = 3.14159; char c = 'A'; bool t = true;\n" +
          '  printf("[%d|%i|%f|%lf|%.2f|%c|%c|%d]\\n", 42, -5, pi, 2.5, pi, c, c + 1, t);\n' +
          '  printf("[%5d|%-5d|%05d|%-05d|%.3d|%8.3f|%-8.1f|%3c|%-3c]\\n", 42, 42, -42, 7, 7, pi, pi, c, c);\n' +
          '  printf("%f %f %.0f\\n", 1.0 / 0, -1.0 / 0, 2.5);',
      ),
    ).toBe(
      "[42|-5|3.141590|2.500000|3.14|A|B|1]\n" +
        "[   42|42   |-0042|7    |007|   3.142|3.1     |  A|A  ]\n" +
        "inf -inf 3\n",
    );
  });

  it("formatConverted: default format and NaN", () => {
    expect(formatConverted({ kind: "float", value: 2 }, null)).toBe("2.0");
    expect(formatConverted({ kind: "float", value: Number.NaN }, conv("f"))).toBe("nan");
    expect(formatConverted({ kind: "int", value: 7 }, conv("s"))).toBe("7");
  });

  it("loops with break and continue", () => {
    expect(
      output(
        '  for (int i = 0; i < 10; i++) {\n    if (i % 2 == 0) continue;\n    if (i > 7) break;\n    printf("%d ", i);\n  }\n  int k = 3;\n  do { printf("k%d ", k); k--; } while (k > 0);\n  printf("\\n");',
      ),
    ).toBe("1 3 5 7 k3 k2 k1 \n");
  });

  it("recursion: factorial and fibonacci", () => {
    const definitions =
      "int fact(int n) { if (n <= 1) return 1; return n * fact(n - 1); }\nint fib(int n) { if (n < 2) return n; return fib(n - 1) + fib(n - 2); }\n";
    expect(output('  printf("%d %d %d\\n", fact(10), fib(15), fib(1));', "", definitions)).toBe(
      "3628800 610 1\n",
    );
  });

  it("arrays: sum, max and element updates", () => {
    expect(
      output(
        '  int a[5] = {4, 9, 2};\n  a[3] = 7; a[4] += a[1];\n  int s = 0, m = a[0];\n  for (int i = 0; i < 5; i++) { s += a[i]; if (a[i] > m) m = a[i]; }\n  printf("sum=%d max=%d a[4]=%d\\n", s, m, a[4]);',
      ),
    ).toBe("sum=31 max=9 a[4]=9\n");
  });

  it("input: int, double, float, char and array elements", () => {
    expect(
      output(
        '  int n; double d; float f; char c; int a[2];\n  scanf("%d %lf", &n, &d);\n  scanf("%f %c", &f, &c);\n  scanf("%d%d", &a[0], &a[1]);\n  printf("%d %.2f %.1f %c %d\\n", n, d, f, c, a[0] + a[1]);',
        "  -12 3.75\n2.5   x 4 5",
      ),
    ).toBe("-12 3.75 2.5 x 9\n");
  });

  it("input errors stop the program", () => {
    const source = inMain('  int n;\n  scanf("%d", &n);\n  printf("%d", n);');
    expect(run(source, { stdin: "" }).errors.map((error) => error.message)).toEqual([
      "Input ended: no int value left to read into 'n'",
    ]);
    expect(run(source, { stdin: "abc" }).errors.map((error) => error.message)).toEqual([
      "Invalid input 'abc': expected an int value for 'n'",
    ]);
  });

  it("runtime errors: division by zero, modulo by zero, index out of bounds", () => {
    const divide = run(inMain('  int z = 0;\n  printf("before\\n");\n  printf("%d", 5 / z);'));
    expect(divide.stdout).toBe("before\n");
    expect(divide.errors).toEqual([{ message: "Division by zero", line: 6 }]);
    expect(run(inMain("  int z = 0;\n  int r = 5 % z;")).errors[0].message).toBe("Modulo by zero");
    expect(run(inMain("  int a[3]; int i = 3;\n  a[i] = 1;")).errors[0].message).toBe(
      "Array index 3 is out of bounds for array 'a' of size 3",
    );
  });

  it("stops an infinite loop at the step limit", () => {
    const result = run(inMain('  while (1) { }\n  printf("never");'), { maxSteps: 1000 });
    expect(result.stdout).toBe("");
    expect(result.errors[0].message).toBe(
      "Execution limit reached: stopped after 1,000 instructions (is there an infinite loop?)",
    );
  });

  it("main without return finishes normally", () => {
    expect(run('#include <stdio.h>\nint main(void) {\n  printf("x");\n}').errors).toEqual([]);
  });
});
