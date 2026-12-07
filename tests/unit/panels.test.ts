/**
 * Phase panel tests (server-side rendering in Node): every panel renders for
 * every sample program, and shows the key information for its phase.
 */
import { describe, expect, it } from "vitest";
import { createElement, type FunctionComponent } from "react";
import { renderToString } from "react-dom/server";
import { readFileSync } from "node:fs";
import {
  compile,
  explainDiagnostic,
  SEMANTIC_EXPLANATIONS,
  type CompilationResult,
} from "../../src/compiler";
import { SAMPLES } from "../../src/samples";
import type { SourceLinkProps } from "../../src/components/uiTypes";
import AstPanel from "../../src/components/phases/AstPanel";
import LexerPanel from "../../src/components/phases/LexerPanel";
import ParserPanel from "../../src/components/phases/ParserPanel";
import SemanticPanel from "../../src/components/phases/SemanticPanel";
import SymbolTablePanel from "../../src/components/phases/SymbolTablePanel";
import TacPanel from "../../src/components/phases/TacPanel";
import { firstCodeBlock } from "../../src/components/phases/panelUtils";

type PanelProps = SourceLinkProps & { result: CompilationResult };

const PANELS: Record<string, FunctionComponent<PanelProps>> = {
  LexerPanel,
  ParserPanel,
  AstPanel,
  SymbolTablePanel,
  SemanticPanel,
  TacPanel,
};

/** Renders a panel to HTML text (tags removed, entities decoded) for easy matching. */
function renderText(panel: FunctionComponent<PanelProps>, source: string): string {
  const props: PanelProps = { result: compile(source), onHoverLine: () => {}, onJumpTo: () => {} };
  return renderToString(createElement(panel, props))
    .replace(/<!-- -->/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");
}

const manualSample = SAMPLES[0].source;

describe("phase panels render for every sample", () => {
  for (const [name, panel] of Object.entries(PANELS)) {
    it(`${name} renders all ${SAMPLES.length} samples and an empty program`, () => {
      for (const sample of [...SAMPLES.map((s) => s.source), ""]) {
        expect(() => renderText(panel, sample)).not.toThrow();
      }
    });
  }
});

describe("LexerPanel", () => {
  it("shows the token table with category counts", () => {
    const text = renderText(LexerPanel, manualSample);
    expect(text).toContain("No lexical errors: 59 tokens");
    expect(text).toContain("keyword: 8"); // int int bool while if else print print
    expect(text).toContain("KW_WHILE while 7 1");
  });

  it("highlights error tokens and lists lexical errors", () => {
    const text = renderText(LexerPanel, "int x = 1 @ 2;");
    expect(text).toContain("1 lexical error(s)");
    expect(text).toContain("ERROR @");
    expect(text).toContain("[Line 1:11] Lexical Error LEX001: Invalid character '@'");
  });
});

describe("ParserPanel", () => {
  it("shows the success banner and the parse trace", () => {
    const text = renderText(ParserPanel, manualSample);
    expect(text).toContain("Syntax valid: the program conforms to the grammar.");
    expect(text).toContain("→ whileStatement");
    expect(text).toContain("✓ match 'while'");
  });

  it("shows syntax errors with their recovery notes", () => {
    const text = renderText(ParserPanel, "x = ; print x;");
    expect(text).toContain("1 syntax error(s)");
    expect(text).toContain("Syntax Error SYN004");
    expect(text).toContain("Line 1: Skipped ';'; resuming at 'print'");
  });

  it("takes the grammar from docs/grammar.md", () => {
    const grammar = firstCodeBlock(readFileSync("docs/grammar.md", "utf8"));
    expect(grammar.startsWith("program        → statement* EOF")).toBe(true);
    expect(grammar).toContain("primary        → INT_LITERAL");
    expect(grammar).not.toContain("```");
  });
});

describe("AstPanel", () => {
  it("shows the interactive tree with roles and line badges", () => {
    const text = renderText(AstPanel, manualSample);
    expect(text).toContain("Condition: BinaryOp (>) line 7");
    expect(text).toContain("Copy DOT");
    expect(text).toContain("Download .dot");
  });

  it("warns when the AST is partial", () => {
    expect(renderText(AstPanel, "int x = ;")).toContain("Partial AST");
  });
});

describe("SymbolTablePanel", () => {
  it("groups variables by scope and shows the scope tree", () => {
    const text = renderText(SymbolTablePanel, "int a;\n{\n  float b;\n}");
    expect(text).toContain("Scope #0 (global, level 0, from line 1)");
    expect(text).toContain("Scope #1 (block, level 1, lines 2-4)");
    expect(text).toContain("b float #1 1 #0 3");
    expect(text).toContain("#1 (lines 2-4) b: float");
  });

  it("shows scope chips and colored type badges", () => {
    const props = {
      result: compile("int a; bool c;\n{\n  float b;\n}"),
      onHoverLine: () => {},
      onJumpTo: () => {},
    };
    const html = renderToString(createElement(SymbolTablePanel, props));
    expect(html).toContain("all scopes");
    for (const type of ["int", "float", "bool"]) expect(html).toContain(`var(--type-${type})`);
  });

  it("lists declaration and scope errors", () => {
    const text = renderText(SymbolTablePanel, "{ int t; }\nprint t;");
    expect(text).toContain("1 declaration/scope error(s)");
    expect(text).toContain("SEM003");
  });
});

describe("SemanticPanel", () => {
  it("shows the checklist and explains each error", () => {
    const text = renderText(SemanticPanel, "print z;");
    expect(text).toContain("❌ Undeclared variables SEM001");
    expect(text).toContain("1 error(s)");
    expect(text).toContain("✅ Redeclarations");
    expect(text).toContain(`Why: ${explainDiagnostic("SEM001")}`);
  });

  it("has an explanation for every semantic error and warning code", () => {
    for (const code of ["SEM001", "SEM002", "SEM003", "SEM004", "SEM005", "SEM006", "SEM007"]) {
      expect(SEMANTIC_EXPLANATIONS[code], code).toBeTruthy();
    }
    for (const code of ["SEMW01", "SEMW02", "SEMW03"]) {
      expect(SEMANTIC_EXPLANATIONS[code], code).toBeTruthy();
    }
    expect(explainDiagnostic("NOPE")).toBe("");
  });
});

describe("TacPanel", () => {
  it("shows numbered instructions with source lines", () => {
    const text = renderText(TacPanel, manualSample);
    expect(text).toContain("19 instruction(s), 4 temporaries, 4 label(s)");
    expect(text).toContain("001 x = 10 line 4");
    expect(text).toContain("004 L1: line 7");
    expect(text).toContain("Copy TAC");
  });

  it("colors temporaries, labels and jumps", () => {
    const props = { result: compile(manualSample), onHoverLine: () => {}, onJumpTo: () => {} };
    const html = renderToString(createElement(TacPanel, props));
    expect(html).toMatch(/color:var\(--color-lexer\)">\s*t1/); // temporary
    expect(html).toMatch(/color:var\(--color-warn\)">\s*(goto|ifFalse)/); // jump keyword
    expect(html).toMatch(/color:var\(--color-tac-end\)">L1:/); // label
  });

  it("explains why TAC was skipped", () => {
    expect(renderText(TacPanel, "print z;")).toContain(
      "TAC generation skipped because earlier phases reported 1 error (1 semantic)",
    );
  });
});
