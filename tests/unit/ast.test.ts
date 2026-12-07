/**
 * Phase 3 tests: AST text printer, DOT exporter, and UI tree serializer.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { tokenize } from "../../src/compiler/lexer/lexer";
import { parse } from "../../src/compiler/parser/parser";
import type { ProgramNode } from "../../src/compiler/ast/astTypes";
import { countNodes } from "../../src/compiler/ast/astNodeInfo";
import { printAst } from "../../src/compiler/ast/astPrinter";
import { astToDot, escapeDotString } from "../../src/compiler/ast/astToDot";
import { astToTree, type AstTreeNode } from "../../src/compiler/ast/astToTree";

function astOf(source: string): ProgramNode {
  const result = parse(tokenize(source).tokens);
  expect(result.errors).toEqual([]);
  return result.ast;
}

const manualSample = readFileSync(
  new URL("../programs/valid_manual_sample.mini", import.meta.url),
  "utf8",
);

/** Expected text tree of the manual Section 5.5 sample (a hand-checked snapshot). */
const MANUAL_SAMPLE_TREE = `Program
├── VarDecl (int x) [line 1]
├── VarDecl (int y) [line 2]
├── VarDecl (bool flag) [line 3]
├── Assign (x) [line 4]
│   └── Value: IntLiteral 10
├── Assign (y) [line 5]
│   └── Value: IntLiteral 0
├── Assign (flag) [line 6]
│   └── Value: BoolLiteral true
├── While [line 7]
│   ├── Condition: BinaryOp (>)
│   │   ├── Identifier x
│   │   └── IntLiteral 0
│   └── Body: Block
│       ├── Assign (y) [line 8]
│       │   └── Value: BinaryOp (+)
│       │       ├── Identifier y
│       │       └── Identifier x
│       └── Assign (x) [line 9]
│           └── Value: BinaryOp (-)
│               ├── Identifier x
│               └── IntLiteral 1
└── If [line 11]
    ├── Condition: BinaryOp (==)
    │   ├── Identifier flag
    │   └── BoolLiteral true
    ├── Then: Block
    │   └── Print [line 12]
    │       └── Value: Identifier y
    └── Else: Block
        └── Print [line 14]
            └── Value: Identifier x`;

describe("AST text printer", () => {
  it("prints the manual sample as the expected tree", () => {
    expect(printAst(astOf(manualSample))).toBe(MANUAL_SAMPLE_TREE);
  });

  it("shows declaration initializers, unary operators, floats and missing else", () => {
    const text = printAst(astOf("float f = -2.50;\nif (!ok) print f;"));
    expect(text).toBe(
      [
        "Program",
        "├── VarDecl (float f) [line 1]",
        "│   └── Initializer: UnaryOp (-)",
        "│       └── FloatLiteral 2.50",
        "└── If [line 2]",
        "    ├── Condition: UnaryOp (!)",
        "    │   └── Identifier ok",
        "    └── Then: Print [line 2]",
        "        └── Value: Identifier f",
      ].join("\n"),
    );
  });

  it("an empty program prints just 'Program'", () => {
    expect(printAst(astOf(""))).toBe("Program");
  });

  it("prints one line per AST node", () => {
    const ast = astOf(manualSample);
    expect(printAst(ast).split("\n")).toHaveLength(countNodes(ast));
  });
});

describe("AST DOT exporter", () => {
  const ast = astOf(manualSample);
  const dot = astToDot(ast);

  it("is a digraph with balanced braces", () => {
    expect(dot.startsWith("digraph AST {")).toBe(true);
    expect(dot.endsWith("}")).toBe(true);
    const opens = dot.split("{").length - 1;
    const closes = dot.split("}").length - 1;
    expect(opens).toBe(closes);
  });

  it("declares exactly one DOT node per AST node, and one edge per parent-child link", () => {
    const nodeDeclarations = dot.split("\n").filter((line) => /^ {2}n\d+ \[label=/.test(line));
    const edges = dot.split("\n").filter((line) => /^ {2}n\d+ -> n\d+/.test(line));
    expect(nodeDeclarations).toHaveLength(countNodes(ast));
    expect(edges).toHaveLength(countNodes(ast) - 1);
  });

  it("labels nodes with their line and edges with their role", () => {
    expect(dot).toContain('n0 [label="Program\\nline 1"');
    expect(dot).toContain('[label="While\\nline 7"');
    expect(dot).toMatch(/n\d+ -> n\d+ \[label="Condition"\];/);
    expect(dot).toMatch(/n\d+ -> n\d+ \[label="Else"\];/);
  });

  it("escapes quotes, backslashes and newlines in labels", () => {
    expect(escapeDotString('a "b" \\ c\nd')).toBe('a \\"b\\" \\\\ c\\nd');
  });
});

describe("AST UI tree serializer", () => {
  const tree = astToTree(astOf(manualSample));

  function allNodes(node: AstTreeNode): AstTreeNode[] {
    return [node, ...node.children.flatMap(allNodes)];
  }

  it("gives every node a unique id in pre-order", () => {
    const ids = allNodes(tree).map((n) => n.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.slice(0, 3)).toEqual(["n0", "n1", "n2"]);
  });

  it("keeps labels, roles, kinds and source lines", () => {
    expect(tree).toMatchObject({ id: "n0", kind: "Program", label: "Program", role: null });
    const whileNode = tree.children[6];
    expect(whileNode).toMatchObject({ kind: "While", label: "While", line: 7, column: 1 });
    expect(whileNode.children.map((c) => `${c.role}: ${c.label}`)).toEqual([
      "Condition: BinaryOp (>)",
      "Body: Block",
    ]);
    expect(whileNode.children[1].children[0]).toMatchObject({ label: "Assign (y)", line: 8 });
  });

  it("is plain data (survives a JSON round trip unchanged)", () => {
    expect(JSON.parse(JSON.stringify(tree))).toEqual(tree);
  });
});
