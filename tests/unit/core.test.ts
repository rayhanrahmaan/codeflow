/**
 * Shared core of the C, C++ and Java modes (stage 2): new tokens and
 * operators, for / do-while / break / continue, ++ -- and compound
 * assignment, char and double, several variables per declaration.
 *
 * C, C++ and Java need a main function (stages 5 to 7), so their snippets
 * are compiled inside main (see `compileIn`): their lines move down by 2. The mini-safety tests check that none
 * of this leaks into mini mode.
 */
import { describe, expect, it } from "vitest";
import {
  allErrors,
  compile,
  type BlockNode,
  type CompilationResult,
  formatDiagnostic,
  printAst,
  printTac,
  tokenize,
  type Language,
  type TokenType,
} from "../../src/compiler/index";
import { binaryResultType, conversion, isCondition } from "../../src/compiler/semantic/typeRules";
import { LANGUAGE_RULES } from "../../src/compiler/language";

/** Token types of `source` in `language`, without EOF. */
function types(source: string, language: Language): TokenType[] {
  return tokenize(source, language)
    .tokens.filter((token) => token.type !== "EOF")
    .map((token) => token.type);
}

/** The two lines put before a snippet in main, and what closes it, in the modes that need main. */
const MAIN_WRAP: Partial<Record<Language, { prefix: string; suffix: string }>> = {
  c: { prefix: "#include <stdbool.h>\nint main(void) {", suffix: "}" },
  cpp: { prefix: "using namespace std;\nint main() {", suffix: "}" },
  java: { prefix: "public class Main {\npublic static void main(String[] args) {", suffix: "}\n}" },
};

/**
 * Compiles a snippet. In C, C++ and Java it is wrapped as the body of main,
 * so its lines move down by 2; mini compiles it as it is.
 */
function compileIn(source: string, language: Language): CompilationResult {
  const wrap = MAIN_WRAP[language];
  return compile(
    wrap === undefined ? source : `${wrap.prefix}\n${source}\n${wrap.suffix}`,
    language,
  );
}

/** The statements to look at: main's body in C, C++ and Java, the whole program in mini. */
function body(result: CompilationResult): BlockNode {
  const ast = result.ast!;
  const methods = ast.statements.flatMap((statement) =>
    statement.kind === "ClassDecl" ? statement.methods : [statement],
  );
  const main = methods.find((statement) => statement.kind === "FunctionDecl");
  if (main?.kind === "FunctionDecl") return main.body;
  return { kind: "Block", statements: ast.statements, endLine: 0, line: 1, column: 1 };
}

/** Error codes of every phase. */
function errorCodes(source: string, language: Language = "c"): string[] {
  return allErrors(compileIn(source, language)).map((error) => error.code);
}

/** Warning codes of the semantic phase. */
function warningCodes(source: string, language: Language = "c"): string[] {
  return compileIn(source, language).semanticWarnings.map((warning) => warning.code);
}

/** TAC of a snippet that must compile without errors (outside mini without `func main:` and `end func`). */
function tac(source: string, language: Language = "c"): string {
  const result = compileIn(source, language);
  expect(allErrors(result).map(formatDiagnostic)).toEqual([]);
  const lines = printTac(result.tac ?? []).split("\n");
  return (MAIN_WRAP[language] === undefined ? lines : lines.slice(1, -1)).join("\n");
}

describe("lexer: C-family tokens", () => {
  it("scans ++ -- and the compound assignments with maximal munch", () => {
    expect(types("i++ j-- a+=1 b-=2 c*=3 d/=4 e%=5", "c")).toEqual([
      "IDENTIFIER",
      "INCREMENT",
      "IDENTIFIER",
      "DECREMENT",
      "IDENTIFIER",
      "PLUS_ASSIGN",
      "INT_LITERAL",
      "IDENTIFIER",
      "MINUS_ASSIGN",
      "INT_LITERAL",
      "IDENTIFIER",
      "STAR_ASSIGN",
      "INT_LITERAL",
      "IDENTIFIER",
      "SLASH_ASSIGN",
      "INT_LITERAL",
      "IDENTIFIER",
      "PERCENT_ASSIGN",
      "INT_LITERAL",
    ]);
  });

  it("keeps comments working next to /=", () => {
    expect(types("x /= 2; // note\n/* block */ y", "cpp")).toEqual([
      "IDENTIFIER",
      "SLASH_ASSIGN",
      "INT_LITERAL",
      "SEMICOLON",
      "IDENTIFIER",
    ]);
  });

  it("scans the new keywords and the comma", () => {
    expect(types("for do break continue char double ,", "c")).toEqual([
      "KW_FOR",
      "KW_DO",
      "KW_BREAK",
      "KW_CONTINUE",
      "KW_CHAR",
      "KW_DOUBLE",
      "COMMA",
    ]);
  });

  it("spells the boolean type bool in C/C++ and boolean in Java", () => {
    expect(types("bool boolean", "cpp")).toEqual(["KW_BOOL", "IDENTIFIER"]);
    expect(types("bool boolean", "java")).toEqual(["IDENTIFIER", "KW_BOOL"]);
  });

  it("scans character literals with escapes", () => {
    const { tokens, errors } = tokenize(`'a' '\\n' '\\'' '\\\\' '0'`, "java");
    expect(errors).toEqual([]);
    expect(tokens.slice(0, -1).map((token) => [token.type, token.lexeme])).toEqual([
      ["CHAR_LITERAL", "'a'"],
      ["CHAR_LITERAL", "'\\n'"],
      ["CHAR_LITERAL", "'\\''"],
      ["CHAR_LITERAL", "'\\\\'"],
      ["CHAR_LITERAL", "'0'"],
    ]);
  });

  it.each([
    ["''", "Empty character literal ''"],
    ["'ab'", "Character literal 'ab' has more than one character"],
    ["'\\q'", "Unknown escape sequence '\\q'"],
    ["'a\nx", "Unterminated character literal: missing closing '"],
    ["'", "Unterminated character literal: missing closing '"],
    ["'\\", "Unterminated character literal: missing closing '"],
  ])("reports LEX006 for %j", (source, message) => {
    const { errors } = tokenize(source, "c");
    expect(errors.map((error) => [error.code, error.message])).toEqual([["LEX006", message]]);
  });
});

describe("mini mode is unchanged by the C-family tokens", () => {
  it("lexes ++ += and , exactly as before", () => {
    expect(types("a ++ b += c", "mini")).toEqual([
      "IDENTIFIER",
      "PLUS",
      "PLUS",
      "IDENTIFIER",
      "PLUS",
      "ASSIGN",
      "IDENTIFIER",
    ]);
    expect(tokenize("a, b", "mini").errors.map((error) => error.code)).toEqual(["LEX001"]);
    expect(tokenize("'a'", "mini").errors.map((error) => error.code)).toEqual(["LEX001", "LEX001"]);
  });

  it("treats the new keywords as identifiers", () => {
    expect(types("for do break continue char double boolean", "mini")).toEqual(
      Array<TokenType>(7).fill("IDENTIFIER"),
    );
  });

  it("keeps the non-associative relational rule and assignment as a statement", () => {
    expect(errorCodes("int a; int b; int c; bool x = a < b < c;", "mini")).toEqual(["SYN006"]);
    expect(errorCodes("int a; a++;", "mini")).toEqual(["SYN007"]);
  });

  it("uses no short-circuit jumps for && and ||", () => {
    expect(tac("bool a = true; bool b = a && false;", "mini")).toBe(
      "a = true\nt1 = a && false\nb = t1",
    );
  });
});

describe("parser: C-family statements", () => {
  it("parses several variables in one declaration", () => {
    const result = compileIn("int a = 1, b, c = a + 2;", "c");
    expect(allErrors(result)).toEqual([]);
    expect(printAst(body(result))).toBe(
      [
        "Block",
        "└── DeclList [line 3]",
        "    ├── VarDecl (int a) [line 3]",
        "    │   └── Initializer: IntLiteral 1",
        "    ├── VarDecl (int b) [line 3]",
        "    └── VarDecl (int c) [line 3]",
        "        └── Initializer: BinaryOp (+)",
        "            ├── Identifier a",
        "            └── IntLiteral 2",
      ].join("\n"),
    );
  });

  it("parses a for loop with its four parts", () => {
    const result = compileIn("int s = 0;\nfor (int i = 0; i < 3; i++) s += i;", "c");
    expect(allErrors(result)).toEqual([]);
    expect(printAst(body(result))).toContain(
      [
        "└── For [line 4]",
        "    ├── Init: VarDecl (int i) [line 4]",
        "    │   └── Initializer: IntLiteral 0",
        "    ├── Condition: BinaryOp (<)",
        "    │   ├── Identifier i",
        "    │   └── IntLiteral 3",
        "    ├── Update: UpdateExpr (i++)",
        "    └── Body: ExprStmt [line 4]",
        "        └── AssignExpr (s +=)",
        "            └── Value: Identifier i",
      ].join("\n"),
    );
  });

  it("allows every part of a for header to be empty", () => {
    const result = compileIn("for (;;) break;", "java");
    expect(allErrors(result)).toEqual([]);
    expect(printAst(body(result))).toBe("Block\n└── For [line 3]\n    └── Body: Break [line 3]");
  });

  it("parses do-while, continue, prefix and postfix updates", () => {
    const result = compileIn(
      "int i = 0;\ndo { ++i; if (i < 2) continue; i--; } while (i < 5);",
      "c",
    );
    expect(allErrors(result)).toEqual([]);
    const ast = printAst(body(result));
    expect(ast).toContain("DoWhile [line 4]");
    expect(ast).toContain("UpdateExpr (++i)");
    expect(ast).toContain("UpdateExpr (i--)");
    expect(ast).toContain("Continue [line 4]");
  });

  it("turns `x = e;` into the same Assign node mini uses", () => {
    const result = compileIn("int x; x = 4;", "cpp");
    expect(printAst(result.ast!)).toContain("Assign (x) [line 3]");
  });

  it("parses assignment as a right-associative expression", () => {
    const result = compileIn("int a, b; a = b = 7;", "c");
    expect(allErrors(result)).toEqual([]);
    expect(printAst(body(result))).toContain(
      "Assign (a) [line 3]\n    └── Value: AssignExpr (b =)\n        └── Value: IntLiteral 7",
    );
  });

  it("makes relational operators left-associative (no SYN006)", () => {
    expect(compileIn("bool a = 1 < 2 < 3;", "c").syntaxErrors).toEqual([]);
  });

  it("records the new rules in the parse trace", () => {
    const rules = compileIn("for (int i = 0; i < 2; i++) {}", "c").parseTrace.map(
      (entry) => entry.rule,
    );
    expect(rules).toEqual(
      expect.arrayContaining(["forStatement", "declarator", "assignExpr", "postfix"]),
    );
  });
});

describe("parser: C-family syntax errors and recovery", () => {
  it.each([
    ["5 = x;", "Invalid assignment target: the left side of '=' must be a variable"],
    ["int a; (a + 1)++;", "Invalid assignment target: the operand of '++' must be a variable"],
    ["int a; ++(a + 1);", "Invalid assignment target: the operand of '++' must be a variable"],
  ])("SYN008 for %j", (source, message) => {
    const { syntaxErrors } = compileIn(source, "c");
    expect(syntaxErrors.map((error) => [error.code, error.message])).toEqual([["SYN008", message]]);
  });

  it("reports a missing ';' inside a for header", () => {
    const { syntaxErrors } = compileIn("for (int i = 0 i < 3; i++) {}", "c");
    expect(syntaxErrors[0].code).toBe("SYN001");
    expect(syntaxErrors[0].message).toBe("Expected ';' after the 'for' initializer but found 'i'");
  });

  it("reports a missing 'while' after a do body", () => {
    const { syntaxErrors } = compileIn("int i; do { i++; } (i < 3);", "c");
    expect(syntaxErrors[0].message).toBe("Expected 'while' after the body of 'do' but found '('");
  });

  it("reports missing ';' after break, do-while and expressions", () => {
    const codes = compileIn(
      "int i;\nwhile (i < 1) { break }\ndo i++; while (i < 2)\ni++",
      "c",
    ).syntaxErrors;
    expect(codes.map((error) => error.message)).toEqual([
      "Expected ';' after 'break' but found '}'",
      "Expected ';' after 'do-while' statement but found 'i'",
      "Expected ';' after expression but found '}'",
    ]);
  });

  it("names the C-family statements in SYN005 and recovers at the next statement", () => {
    const result = compileIn("int a;\n) a = 1;\nfor (;;) break;", "java");
    expect(result.syntaxErrors.map((error) => error.message)).toEqual([
      "Unexpected ')': a statement must start with a type, a variable name, 'if', 'while', 'do', 'for', 'break', 'continue', 'return' or '{'",
    ]);
    expect(body(result).statements.map((statement) => statement.kind)).toEqual(["VarDecl", "For"]);
  });

  it("accepts expression statements that start with a literal or '('", () => {
    expect(compileIn("int a; (a)++; -a;", "c").syntaxErrors).toEqual([]);
  });
});

describe("semantic: C-family rules", () => {
  it("SEM008: break and continue outside a loop", () => {
    const result = compileIn("break;\ncontinue;\nwhile (true) { break; }", "java");
    expect(result.semanticErrors.map(formatDiagnostic)).toEqual([
      "[Line 3:1] Semantic Error SEM008: 'break' is only allowed inside a loop (while, do-while or for)",
      "[Line 4:1] Semantic Error SEM008: 'continue' is only allowed inside a loop (while, do-while or for)",
    ]);
    expect(result.checklist.find((check) => check.code === "SEM008")?.count).toBe(2);
  });

  it("scopes a for-loop variable to the loop (SEM003 after it)", () => {
    expect(errorCodes("for (int i = 0; i < 2; i++) {}\ni = 5;")).toEqual(["SEM003"]);
    const scopes = compileIn("for (int i = 0; i < 2; i++) { int j = i; }", "c").symbolTable.scopes;
    expect(
      scopes.map((scope) => [scope.id, scope.level, scope.entries.map((e) => e.name)]),
    ).toEqual([
      [0, 0, []],
      [1, 1, []],
      [2, 2, ["i"]],
      [3, 3, ["j"]],
    ]);
  });

  it("allows int conditions in C/C++ but not in Java", () => {
    expect(errorCodes("int n = 3; while (n) n--;", "c")).toEqual([]);
    expect(errorCodes("int n = 3; while (n) n--;", "cpp")).toEqual([]);
    const java = compileIn("int n = 3; while (n) n--; do n++; while (n);", "java").semanticErrors;
    expect(java.map((error) => error.message)).toEqual([
      "Condition of 'while' must be 'boolean' but found 'int'",
      "Condition of 'do-while' must be 'boolean' but found 'int'",
    ]);
    expect(errorCodes("int n; for (n = 0; n; n++) {}", "java")).toEqual(["SEM006"]);
  });

  it("treats bool as an integer in C/C++ only", () => {
    expect(errorCodes("int x = true + 1; bool b = 5; bool c = !x && 2;", "c")).toEqual([]);
    expect(
      compileIn("int x = true + 1;", "java").semanticErrors.map((error) => error.message),
    ).toEqual(["Operator '+' cannot be applied to 'boolean' and 'int'"]);
    expect(errorCodes("int x = 1; boolean b = !x;", "java")).toEqual(["SEM007"]);
  });

  it("narrowing: warning in C/C++, error in Java", () => {
    expect(errorCodes("int x = 2.5;", "c")).toEqual([]);
    expect(compileIn("int x = 2.5;", "c").semanticWarnings.map(formatDiagnostic)).toEqual([
      "[Line 3:1] Semantic Warning SEMW04: Implicit conversion from 'double' to 'int' in assignment to 'x' drops the fractional part",
    ]);
    expect(compileIn("int x = 2.5;", "java").semanticErrors.map((error) => error.message)).toEqual([
      "Cannot assign 'double' to variable 'x' of type 'int'",
    ]);
    expect(errorCodes("float f = 2.5;", "java")).toEqual(["SEM005"]);
    expect(
      errorCodes("double d = 2; float f = 1; d = f; int i = 'a'; char c = 65;", "java"),
    ).toEqual(["SEM005"]);
    expect(warningCodes("float f = 2.5; char c = 300;", "c")).toEqual([]);
  });

  it("types char as a small integer and double literals as double", () => {
    expect(errorCodes("char c = 'a'; int n = c + 1; c++; double d = c * 1.5;", "java")).toEqual([]);
    expect(errorCodes("double d = 7.5 % 2;", "java")).toEqual([]);
    expect(errorCodes("double d = 7.5 % 2;", "c")).toEqual(["SEM004"]);
  });

  it("checks ++, -- and compound assignment operands", () => {
    const result = compileIn("boolean b = true; b++; b += 1; int i = 0; i += 2.5; i %= 2;", "java");
    expect(result.semanticErrors.map((error) => error.message)).toEqual([
      "Operator '++' cannot be applied to 'boolean'",
      "Operator '+=' cannot be applied to 'boolean' and 'int'",
    ]);
    expect(errorCodes("int k; k++; k += 1; z++; z += 1; z = 1; int q = (z = 2);", "c")).toEqual([
      "SEM001",
      "SEM001",
      "SEM001",
      "SEM001",
    ]);
  });

  it("SEMW02 and SEMW05: reads before assignment and unused results", () => {
    expect(compileIn("int k; k++;", "c").semanticWarnings.map((warning) => warning.code)).toEqual([
      "SEMW02",
    ]);
    expect(warningCodes("int k = 0; k + 1; k;", "cpp")).toEqual(["SEMW05", "SEMW05"]);
  });

  it("keeps the shadowing warning for a for variable", () => {
    expect(warningCodes("int i = 0; for (int i = 1; i < 2; i++) {}", "c")).toEqual(["SEMW01"]);
  });

  it("adds the loop-control row to the checklist only outside mini", () => {
    expect(compileIn("int a;", "c").checklist.map((check) => check.code)).toContain("SEM008");
    expect(compileIn("int a;", "mini").checklist.map((check) => check.code)).not.toContain(
      "SEM008",
    );
  });
});

describe("type rules for the C-family modes", () => {
  const c = LANGUAGE_RULES.c;
  const java = LANGUAGE_RULES.java;

  it("promotes to the widest arithmetic type", () => {
    expect(binaryResultType("+", "char", "char", java)).toBe("int");
    expect(binaryResultType("*", "int", "float", java)).toBe("float");
    expect(binaryResultType("/", "float", "double", c)).toBe("double");
    expect(binaryResultType("%", "char", "int", c)).toBe("int");
    expect(binaryResultType("%", "double", "int", java)).toBe("double");
    expect(binaryResultType("==", "bool", "int", java)).toBeNull();
    expect(binaryResultType("==", "bool", "int", c)).toBe("bool");
  });

  it("classifies conversions", () => {
    expect(conversion("double", "char", java)).toBe("ok");
    expect(conversion("int", "double", c)).toBe("narrowing");
    expect(conversion("float", "double", c)).toBe("ok");
    expect(conversion("char", "int", java)).toBe("error");
    expect(conversion("bool", "int", java)).toBe("error");
    expect(conversion("bool", "int", c)).toBe("ok");
    expect(conversion("bool", "double", c)).toBe("narrowing");
  });

  it("accepts any number as a C condition", () => {
    expect(isCondition("double", c)).toBe(true);
    expect(isCondition("double", java)).toBe(false);
  });
});

describe("TAC for the C-family statements", () => {
  it("for loop with continue and break", () => {
    expect(
      tac(
        "int s = 0;\nfor (int i = 0; i < 10; i++) {\n  if (i == 2) continue;\n  if (i == 5) break;\n  s += i;\n}",
      ),
    ).toBe(
      [
        "s = 0",
        "i = 0",
        "L1:",
        "t1 = i < 10",
        "ifFalse t1 goto L3",
        "t2 = i == 2",
        "ifFalse t2 goto L4",
        "goto L2",
        "L4:",
        "t3 = i == 5",
        "ifFalse t3 goto L5",
        "goto L3",
        "L5:",
        "s = s + i",
        "L2:",
        "i = i + 1",
        "goto L1",
        "L3:",
      ].join("\n"),
    );
  });

  it("for loop without a condition has no ifFalse", () => {
    expect(tac("for (;;) break;", "java")).toBe("L1:\ngoto L3\nL2:\ngoto L1\nL3:");
  });

  it("do-while jumps back with ifTrue", () => {
    expect(tac("int n = 3;\ndo { n--; } while (n > 0);", "cpp")).toBe(
      ["n = 3", "L1:", "n = n - 1", "L2:", "t1 = n > 0", "ifTrue t1 goto L1", "L3:"].join("\n"),
    );
  });

  it("continue in while jumps to the condition", () => {
    expect(tac("int i = 0;\nwhile (i < 3) { i++; continue; }", "c")).toBe(
      [
        "i = 0",
        "L1:",
        "t1 = i < 3",
        "ifFalse t1 goto L2",
        "i = i + 1",
        "goto L1",
        "goto L1",
        "L2:",
      ].join("\n"),
    );
  });

  it("prefix and postfix updates inside expressions", () => {
    expect(tac("int i = 1; int a = i++; int b = ++i; int c = i-- * 2;")).toBe(
      [
        "i = 1",
        "t1 = i",
        "i = i + 1",
        "a = t1",
        "i = i + 1",
        "b = i",
        "t2 = i",
        "i = i - 1",
        "t3 = t2 * 2",
        "c = t3",
      ].join("\n"),
    );
  });

  it("compound and chained assignment", () => {
    expect(tac("int a = 10, b; a -= 3; a *= 2; a /= 4; a %= 3; a = b = 5;", "java")).toBe(
      ["a = 10", "a = a - 3", "a = a * 2", "a = a / 4", "a = a % 3", "b = 5", "a = b"].join("\n"),
    );
  });

  it("short-circuit && and ||", () => {
    expect(
      tac("int x = 4, y = 0;\nbool ok = y != 0 && x / y > 1;\nbool any = x > 3 || y > 3;"),
    ).toBe(
      [
        "x = 4",
        "y = 0",
        "t1 = y != 0",
        "t2 = false",
        "ifFalse t1 goto L1",
        "t3 = x / y",
        "t4 = t3 > 1",
        "t2 = t1 && t4",
        "L1:",
        "ok = t2",
        "t5 = x > 3",
        "t6 = true",
        "ifTrue t5 goto L2",
        "t7 = y > 3",
        "t6 = t5 || t7",
        "L2:",
        "any = t6",
      ].join("\n"),
    );
  });

  it("renames a shadowing for variable with its scope id", () => {
    expect(tac("int i = 9; for (int i = 0; i < 1; i++) {} i = 2;", "c")).toBe(
      [
        "i = 9",
        "i_2 = 0",
        "L1:",
        "t1 = i_2 < 1",
        "ifFalse t1 goto L3",
        "L2:",
        "i_2 = i_2 + 1",
        "goto L1",
        "L3:",
        "i = 2",
      ].join("\n"),
    );
  });

  it("char literals and nested loops", () => {
    expect(
      tac(
        "char c = 'a';\nint n = 0;\nfor (int i = 0; i < 2; i++)\n  for (int j = 0; j < 2; j++)\n    n++;\nc += 1;",
      ),
    ).toBe(
      [
        "c = 'a'",
        "n = 0",
        "i = 0",
        "L1:",
        "t1 = i < 2",
        "ifFalse t1 goto L3",
        "j = 0",
        "L4:",
        "t2 = j < 2",
        "ifFalse t2 goto L6",
        "n = n + 1",
        "L5:",
        "j = j + 1",
        "goto L4",
        "L6:",
        "L2:",
        "i = i + 1",
        "goto L1",
        "L3:",
        "c = c + 1",
      ].join("\n"),
    );
  });

  it("keeps an unused expression statement's code", () => {
    expect(tac("int k = 1; k + 2;", "cpp")).toBe("k = 1\nt1 = k + 2");
  });
});
