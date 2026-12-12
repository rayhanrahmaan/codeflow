/**
 * Phase 2 tests: the recursive-descent parser.
 *
 * Expressions are compared as compact S-expressions, e.g. `a + b * 2`
 * becomes "(+ a (* b 2))", so the tree shape is easy to read in a test.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { tokenize } from "../../src/compiler/lexer/lexer";
import { parse, type ParseResult } from "../../src/compiler/parser/parser";
import { MAX_TRACE_ENTRIES } from "../../src/compiler/parser/parseTrace";
import { formatDiagnostic } from "../../src/compiler/diagnostics/diagnostic";
import type { ExpressionNode, StatementNode } from "../../src/compiler/ast/astTypes";

function parseSource(source: string): ParseResult {
  return parse(tokenize(source).tokens);
}

function readProgram(name: string): string {
  return readFileSync(new URL(`../programs/${name}`, import.meta.url), "utf8");
}

/** Expression as an S-expression: (op left right), (op operand), or the literal/name. */
function sexpr(node: ExpressionNode): string {
  switch (node.kind) {
    case "BinaryOp":
      return `(${node.operator} ${sexpr(node.left)} ${sexpr(node.right)})`;
    case "UnaryOp":
      return `(${node.operator} ${sexpr(node.operand)})`;
    case "IntLiteral":
    case "FloatLiteral":
      return node.raw;
    case "BoolLiteral":
      return String(node.value);
    case "Identifier":
      return node.name;
    default:
      // Node kinds of the C, C++ and Java modes never occur in these mini tests.
      return `<${node.kind}>`;
  }
}

/** Statement as a compact one-line summary (recursive). */
function show(node: StatementNode): string {
  switch (node.kind) {
    case "VarDecl":
      return node.initializer
        ? `(decl ${node.varType} ${node.name} ${sexpr(node.initializer)})`
        : `(decl ${node.varType} ${node.name})`;
    case "Assign":
      return `(= ${node.name} ${sexpr(node.value)})`;
    case "Print":
      return `(print ${sexpr(node.expression)})`;
    case "Block":
      return `{${node.statements.map(show).join(" ")}}`;
    case "While":
      return `(while ${sexpr(node.condition)} ${show(node.body)})`;
    case "If":
      return node.elseBranch
        ? `(if ${sexpr(node.condition)} ${show(node.thenBranch)} else ${show(node.elseBranch)})`
        : `(if ${sexpr(node.condition)} ${show(node.thenBranch)})`;
    default:
      // Node kinds of the C, C++ and Java modes never occur in these mini tests.
      return `<${node.kind}>`;
  }
}

/** Parses `x = <expr>;` and returns the expression as an S-expression. */
function expr(source: string): string {
  const result = parseSource(`x = ${source};`);
  expect(result.errors).toEqual([]);
  const statement = result.ast.statements[0];
  if (statement.kind !== "Assign") throw new Error("expected an assignment");
  return sexpr(statement.value);
}

/** Parses a program and returns each top-level statement summary. */
function statements(source: string): string[] {
  return parseSource(source).ast.statements.map(show);
}

/** Error codes with positions, e.g. "SYN001@2:6". */
function errorsOf(source: string): string[] {
  return parseSource(source).errors.map((e) => `${e.code}@${e.line}:${e.column}`);
}

describe("parser: manual sample programs", () => {
  it("parses the Section 5.5 sample into the expected AST", () => {
    const { ast, errors } = parseSource(readProgram("valid_manual_sample.mini"));
    expect(errors).toEqual([]);
    expect(ast.statements.map(show)).toEqual([
      "(decl int x)",
      "(decl int y)",
      "(decl bool flag)",
      "(= x 10)",
      "(= y 0)",
      "(= flag true)",
      "(while (> x 0) {(= y (+ y x)) (= x (- x 1))})",
      "(if (== flag true) {(print y)} else {(print x)})",
    ]);

    const whileNode = ast.statements[6];
    expect(whileNode).toMatchObject({ kind: "While", line: 7, column: 1 });
    expect(whileNode.kind === "While" && whileNode.body).toMatchObject({
      kind: "Block",
      line: 7,
      endLine: 10,
    });
    expect(ast.statements[7]).toMatchObject({ kind: "If", line: 11 });
  });

  it("parses the Section 4.6 TAC example", () => {
    const { ast, errors } = parseSource(readProgram("valid_manual_tac_example.mini"));
    expect(errors).toEqual([]);
    expect(ast.statements.map(show)).toEqual([
      "(decl int a)",
      "(decl int b)",
      "(decl int c)",
      "(= a 5)",
      "(= b 10)",
      "(= c (+ a (* b 2)))",
    ]);
  });

  it("an empty program is a Program with no statements", () => {
    const { ast, errors } = parseSource("  // nothing here\n");
    expect(errors).toEqual([]);
    expect(ast).toEqual({ kind: "Program", statements: [], line: 1, column: 1 });
  });
});

describe("parser: expressions, precedence, associativity", () => {
  it("* binds tighter than +", () => {
    expect(expr("a + b * 2")).toBe("(+ a (* b 2))");
    expect(expr("a * b + 2")).toBe("(+ (* a b) 2)");
  });

  it("parentheses override precedence and leave no node behind", () => {
    expect(expr("(a + b) * c")).toBe("(* (+ a b) c)");
    expect(expr("((a))")).toBe("a");
  });

  it("logical operators: ! > && > ||", () => {
    expect(expr("!a && b || c")).toBe("(|| (&& (! a) b) c)");
    expect(expr("a || b && c")).toBe("(|| a (&& b c))");
  });

  it("relational binds tighter than equality, which binds tighter than &&", () => {
    expect(expr("a < b == c < d")).toBe("(== (< a b) (< c d))");
    expect(expr("x >= 1 && y != 2")).toBe("(&& (>= x 1) (!= y 2))");
  });

  it("binary operators are left-associative", () => {
    expect(expr("a - b - c")).toBe("(- (- a b) c)");
    expect(expr("a / b / c")).toBe("(/ (/ a b) c)");
    expect(expr("a % b * c")).toBe("(* (% a b) c)");
    expect(expr("a || b || c")).toBe("(|| (|| a b) c)");
    expect(expr("a == b == c")).toBe("(== (== a b) c)");
  });

  it("unary operators bind tightest and can repeat", () => {
    expect(expr("-x * y")).toBe("(* (- x) y)");
    expect(expr("!!a")).toBe("(! (! a))");
    expect(expr("- -x")).toBe("(- (- x))");
    expect(expr("a - -1")).toBe("(- a (- 1))");
  });

  it("parses every kind of literal", () => {
    expect(expr("3.14 + 007")).toBe("(+ 3.14 007)");
    expect(expr("true && false")).toBe("(&& true false)");
    const statement = parseSource("x = 10.0;").ast.statements[0];
    expect(statement.kind === "Assign" && statement.value).toMatchObject({
      kind: "FloatLiteral",
      value: 10,
      raw: "10.0",
    });
  });

  it("relational operators are non-associative: a < b < c is SYN006", () => {
    const { errors } = parseSource("bool r = a < b < c;");
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({ code: "SYN006", line: 1, column: 16 });
  });

  it("BinaryOp and UnaryOp nodes are positioned at their operator", () => {
    const statement = parseSource("x =\n  a +\n  -b;").ast.statements[0];
    expect(statement.kind === "Assign" && statement.value).toMatchObject({
      kind: "BinaryOp",
      line: 2,
      column: 5,
      right: { kind: "UnaryOp", line: 3, column: 3 },
    });
  });
});

describe("parser: statements", () => {
  it("declarations of each type, with and without initializer", () => {
    expect(statements("int a; float b = 1.5; bool c = !true;")).toEqual([
      "(decl int a)",
      "(decl float b 1.5)",
      "(decl bool c (! true))",
    ]);
  });

  it("while loop and print", () => {
    expect(statements("while (i < 10) { print i; i = i + 1; }")).toEqual([
      "(while (< i 10) {(print i) (= i (+ i 1))})",
    ]);
  });

  it("while and if accept a single statement without braces", () => {
    expect(statements("while (a) a = false; if (b) print 1;")).toEqual([
      "(while a (= a false))",
      "(if b (print 1))",
    ]);
  });

  it("if and if-else", () => {
    expect(statements("if (a) { print 1; }")).toEqual(["(if a {(print 1)})"]);
    expect(statements("if (a) print 1; else print 2;")).toEqual([
      "(if a (print 1) else (print 2))",
    ]);
  });

  it("else-if chains nest in the else branch", () => {
    expect(statements("if (a) print 1; else if (b) print 2; else print 3;")).toEqual([
      "(if a (print 1) else (if b (print 2) else (print 3)))",
    ]);
  });

  it("dangling else binds to the nearest unmatched if", () => {
    expect(statements("if (a) if (b) print x; else print y;")).toEqual([
      "(if a (if b (print x) else (print y)))",
    ]);
    // Braces attach the else to the outer if instead.
    expect(statements("if (a) { if (b) print x; } else print y;")).toEqual([
      "(if a {(if b (print x))} else (print y))",
    ]);
  });

  it("nested blocks record their start and end lines", () => {
    const source = "{\n  int a;\n  {\n    { print a; }\n  }\n}";
    const { ast, errors } = parseSource(source);
    expect(errors).toEqual([]);
    expect(ast.statements.map(show)).toEqual(["{(decl int a) {{(print a)}}}"]);
    const outer = ast.statements[0];
    expect(outer).toMatchObject({ kind: "Block", line: 1, endLine: 6 });
    const middle = outer.kind === "Block" ? outer.statements[1] : null;
    expect(middle).toMatchObject({ kind: "Block", line: 3, endLine: 5 });
  });

  it("an empty block is allowed", () => {
    expect(statements("{} while (a) {}")).toEqual(["{}", "(while a {})"]);
  });
});

describe("parser: syntax errors", () => {
  it("missing ';' is SYN001, reported right after the previous token", () => {
    const { errors } = parseSource("int x;\nx = 5\nprint x;");
    expect(errors).toHaveLength(1);
    expect(formatDiagnostic(errors[0])).toBe(
      "[Line 2:6] Syntax Error SYN001: Expected ';' after assignment to 'x' but found 'print'",
    );
  });

  it("a statement missing only its ';' is kept in the AST", () => {
    const { errors, ast } = parseSource("int x = 5\nint y = x\nprint y");
    expect(errors.map((e) => `${e.code}@${e.line}:${e.column}`)).toEqual([
      "SYN001@1:10",
      "SYN001@2:10",
      "SYN001@3:8",
    ]);
    expect(ast.statements.map(show)).toEqual(["(decl int x 5)", "(decl int y x)", "(print y)"]);
  });

  it("after a missing ';', a junk token is skipped silently (no second error)", () => {
    const { errors, ast } = parseSource("x = 5 6;\nprint x;");
    expect(errors.map((e) => e.code)).toEqual(["SYN001"]);
    expect(ast.statements.map(show)).toEqual(["(= x 5)", "(print x)"]);
  });

  it("missing ';' before '}' names the '}'", () => {
    const { errors } = parseSource("{ print y }");
    expect(errors[0].message).toBe("Expected ';' after print statement but found '}'");
  });

  it("missing ')' is SYN002", () => {
    const { errors, ast } = parseSource("if (x > 0 { print x; }");
    expect(errors.map((e) => e.code)).toEqual(["SYN002"]);
    expect(errors[0].message).toBe("Expected ')' after the 'if' condition but found '{'");
    // Recovery restarts at '{', so the block is still parsed as a statement.
    expect(ast.statements.map(show)).toEqual(["{(print x)}"]);
  });

  it("missing '(' is SYN002, unclosed '(' in an expression is SYN002", () => {
    expect(parseSource("while x > 0) {}").errors[0].message).toBe(
      "Expected '(' after 'while' but found 'x'",
    );
    expect(parseSource("x = (a + b;").errors[0].message).toBe(
      "Expected ')' to close '(' opened at line 1 but found ';'",
    );
  });

  it("missing '}' is SYN003 and the block is kept in the AST", () => {
    const { errors, ast } = parseSource("while (a) {\n  print a;\n");
    expect(errors.map((e) => e.code)).toEqual(["SYN003"]);
    expect(errors[0].message).toBe(
      "Expected '}' to close the block opened at line 1 but found end of input",
    );
    expect(ast.statements.map(show)).toEqual(["(while a {(print a)})"]);
  });

  it("missing expression is SYN004, reported at the unexpected token", () => {
    expect(errorsOf("x = ;")).toEqual(["SYN004@1:5"]);
    expect(errorsOf("x = 5 + ;")).toEqual(["SYN004@1:9"]);
    expect(parseSource("print );").errors[0].message).toBe("Expected an expression but found ')'");
  });

  it("tokens that cannot start a statement are SYN005", () => {
    expect(parseSource("5;").errors[0].message).toBe(
      "Unexpected '5': a statement must start with a type, a variable name, 'if', 'while', 'print' or '{'",
    );
    expect(parseSource("else print x;").errors[0].message).toBe(
      "Unexpected 'else' without a matching 'if'",
    );
  });

  it("a stray '}' at top level is reported once and parsing continues (no infinite loop)", () => {
    const { errors, ast } = parseSource("} int x; } print x;");
    expect(errors.map((e) => e.code)).toEqual(["SYN005", "SYN005"]);
    expect(errors[0].message).toBe("Unexpected '}' without a matching '{'");
    expect(ast.statements.map(show)).toEqual(["(decl int x)", "(print x)"]);
  });

  it("malformed declaration / assignment is SYN007", () => {
    expect(parseSource("int = 5;").errors[0].message).toBe(
      "Expected identifier after type 'int' but found '='",
    );
    expect(parseSource("x 5;").errors[0].message).toBe(
      "Expected '=' after variable name 'x' but found '5'",
    );
    expect(parseSource("x + 1;").errors[0].code).toBe("SYN007");
  });

  it("reports multiple errors in one file thanks to recovery, keeping valid statements", () => {
    const source = [
      "int a = 5", //       line 1: missing ';'
      "int b;", //          line 2: ok
      "b = (a + 2;", //     line 3: missing ')'
      "if (a > b) {", //    line 4
      "  print a", //       line 5: missing ';'
      "}", //               line 6
      "float c = 1.5;", //  line 7: ok
      "c = ;", //           line 8: missing expression
      "print c;", //        line 9: ok
    ].join("\n");
    const { errors, ast } = parseSource(source);
    expect(errors.map((e) => `${e.code}@${e.line}`)).toEqual([
      "SYN001@1",
      "SYN002@3",
      "SYN001@5",
      "SYN004@8",
    ]);
    // Statements that only lack their ';' are kept; the others are dropped.
    expect(ast.statements.map(show)).toEqual([
      "(decl int a 5)",
      "(decl int b)",
      "(if (> a b) {(print a)})",
      "(decl float c 1.5)",
      "(print c)",
    ]);
  });

  it("does not cascade: one mistake gives one error", () => {
    expect(errorsOf("x = 5 + * 3;")).toHaveLength(1);
    expect(errorsOf("int x = (((;")).toHaveLength(1);
    expect(errorsOf("print ) ) ) ;")).toHaveLength(1);
  });

  it("missing '}' is still reported after an earlier error inside the block", () => {
    expect(parseSource("{ x = ;").errors.map((e) => e.code)).toEqual(["SYN004", "SYN003"]);
  });

  it("lexical ERROR tokens are ignored (already reported by the lexer)", () => {
    const { errors, ast } = parseSource("int x = 5 @;\nprint x # ;");
    expect(errors).toEqual([]);
    expect(ast.statements.map(show)).toEqual(["(decl int x 5)", "(print x)"]);
  });

  it("never throws, whatever the token sequence", () => {
    const pieces = [
      "int",
      "x",
      "=",
      "(",
      ")",
      "{",
      "}",
      ";",
      "if",
      "else",
      "while",
      "print",
      "+",
      "<",
      "1",
      "!",
    ];
    let seed = 7;
    for (let run = 0; run < 300; run++) {
      const words: string[] = [];
      for (let i = 0; i < 25; i++) {
        seed = (seed * 1103515245 + 12345) % 2147483648; // simple deterministic pseudo-random
        words.push(pieces[seed % pieces.length]);
      }
      expect(() => parseSource(words.join(" "))).not.toThrow();
    }
  });
});

describe("parser: parse trace", () => {
  it("records balanced enter/exit entries starting and ending with 'program'", () => {
    const { trace } = parseSource("int x = 1 + 2;");
    expect(trace[0]).toMatchObject({ action: "enter", rule: "program", depth: 0 });
    expect(trace[trace.length - 1]).toMatchObject({ action: "exit", rule: "program", depth: 0 });
    const enters = trace.filter((e) => e.action === "enter").length;
    const exits = trace.filter((e) => e.action === "exit").length;
    expect(enters).toBe(exits);
  });

  it("records one match per consumed token, inside the right rule", () => {
    const { trace } = parseSource("print x;");
    const matches = trace.filter((e) => e.action === "match");
    expect(matches.map((m) => `${m.rule}:${m.token}`)).toEqual([
      "printStatement:print",
      "primary:x",
      "printStatement:;",
    ]);
  });

  it("follows the descent through the precedence levels", () => {
    const { trace } = parseSource("print 1;");
    const rules = trace.filter((e) => e.action === "enter").map((e) => `${e.depth}:${e.rule}`);
    expect(rules).toEqual([
      "0:program",
      "1:statement",
      "2:printStatement",
      "3:expression",
      "4:logicalOr",
      "5:logicalAnd",
      "6:equality",
      "7:relational",
      "8:additive",
      "9:multiplicative",
      "10:unary",
      "11:primary",
    ]);
  });

  it("records error and recover entries, and still balances enter/exit after an error", () => {
    const { trace } = parseSource("x = ; print x;");
    const error = trace.find((e) => e.action === "error");
    const recover = trace.find((e) => e.action === "recover");
    expect(error?.message).toBe("Expected an expression but found ';'");
    expect(recover?.message).toBe("Skipped ';'; resuming at 'print'");
    const enters = trace.filter((e) => e.action === "enter").length;
    const exits = trace.filter((e) => e.action === "exit").length;
    expect(enters).toBe(exits);
  });

  it(`is capped at ${MAX_TRACE_ENTRIES} entries for very large programs`, () => {
    const source = "x = 1 + 2 * 3;\n".repeat(500);
    const result = parseSource(source);
    expect(result.trace).toHaveLength(MAX_TRACE_ENTRIES);
    expect(result.traceTruncated).toBe(true);
    expect(result.ast.statements).toHaveLength(500); // the AST is still complete
  });
});
