/**
 * Tests for the UI's non-visual helpers: sample loading, position mapping,
 * diagnostic conversion, and the editor's token highlighting.
 * (They run in Node; no browser is needed.)
 */
import { describe, expect, it } from "vitest";
import { Text } from "@codemirror/state";
import { compile } from "../../src/compiler";
import { buildTokenDecorations } from "../../src/components/editor/miniLanguage";
import { DEFAULT_SAMPLE, SAMPLE_GROUPS, SAMPLES } from "../../src/samples";
import { positionOf, toLintDiagnostics } from "../../src/components/editor/editorPositions";
import { phaseErrorCount, phaseTimeMs } from "../../src/components/phaseSummary";

describe("sample programs", () => {
  it("loads every test program with a title, description and source", () => {
    expect(SAMPLES).toHaveLength(19);
    for (const sample of SAMPLES) {
      expect(sample.title.length).toBeGreaterThan(0);
      expect(sample.description.length).toBeGreaterThan(0);
      expect(sample.source.length).toBeGreaterThan(0);
      expect(sample.source).not.toContain("\r");
    }
    expect(new Set(SAMPLES.map((s) => s.id)).size).toBe(SAMPLES.length);
  });

  it("opens with the manual sample", () => {
    expect(DEFAULT_SAMPLE.id).toBe("valid_manual_sample");
  });

  it("every group has samples, and each sample's outcome matches what compile() reports", () => {
    for (const group of SAMPLE_GROUPS) {
      expect(SAMPLES.some((s) => s.expectedOutcome === group.outcome)).toBe(true);
    }
    for (const sample of SAMPLES) {
      const result = compile(sample.source);
      const firstFailingPhase =
        result.lexicalErrors.length > 0
          ? "lexical"
          : result.syntaxErrors.length > 0
            ? "syntax"
            : result.semanticErrors.length > 0
              ? "semantic"
              : "valid";
      expect(firstFailingPhase, sample.id).toBe(sample.expectedOutcome);
    }
  });
});

describe("editor position mapping", () => {
  const doc = Text.of(["int x;", "  x = 5;", ""]);

  it("maps 1-based line/column to document offsets", () => {
    expect(positionOf(doc, 1, 1)).toBe(0);
    expect(positionOf(doc, 1, 5)).toBe(4);
    expect(positionOf(doc, 2, 3)).toBe(9); // "int x;\n" is 7 characters
  });

  it("clamps positions outside the document", () => {
    expect(positionOf(doc, 99, 1)).toBe(doc.length);
    expect(positionOf(doc, 1, 99)).toBe(6); // end of line 1
    expect(positionOf(doc, 0, 0)).toBe(0);
  });

  it("underlines the whole token at a diagnostic, or marks a point if no token starts there", () => {
    const source = "int x = 5 @;\nprint y";
    const result = compile(source);
    const lint = toLintDiagnostics(
      Text.of(source.split("\n")),
      [...result.lexicalErrors, ...result.syntaxErrors, ...result.semanticErrors],
      result.tokens,
    );
    expect(lint.map((d) => [d.from, d.to, d.severity, d.source])).toEqual([
      [10, 11, "error", "LEX001"], // the '@'
      [20, 20, "error", "SYN001"], // missing ';' after 'y': a point marker
      [19, 20, "error", "SEM001"], // the identifier 'y'
    ]);
    expect(lint[0].message).toBe("[Line 1:11] Lexical Error LEX001: Invalid character '@'");
  });
});

describe("editor highlighting with our lexer", () => {
  /** Every decorated range as "text=class". */
  function marksOf(source: string): string[] {
    const doc = Text.of(source.split("\n"));
    const marks: string[] = [];
    buildTokenDecorations(doc).between(0, doc.length, (from, to, decoration) => {
      const spec = decoration.spec as { class?: string };
      marks.push(`${doc.sliceString(from, to)}=${spec.class}`);
    });
    return marks;
  }

  it("colors tokens by category and treats the gaps as comments", () => {
    // Gaps that are only whitespace are also "comment" ranges; they are invisible.
    expect(marksOf("int x = 1; // note").filter((m) => !m.startsWith(" ="))).toEqual([
      "int=tok-type",
      "x=tok-identifier",
      "==tok-operator",
      "1=tok-literal",
      ";=tok-delimiter",
      " // note=tok-comment",
    ]);
  });

  it("gives type names, other keywords and true/false their own colors", () => {
    const marks = marksOf("while (true) { float f; }").filter((m) => !m.startsWith(" ="));
    expect(marks).toContain("while=tok-keyword");
    expect(marks).toContain("true=tok-boolean");
    expect(marks).toContain("float=tok-type");
  });

  it("marks lexical errors, and colors an unterminated comment to the end", () => {
    expect(marksOf("x @ /* open\nstill open")).toEqual([
      "x=tok-identifier",
      " =tok-comment",
      "@=tok-error",
      " =tok-comment",
      "/*=tok-error",
      " open\nstill open=tok-comment",
    ]);
  });
});

describe("pipeline bar numbers", () => {
  it("counts errors and timings per phase", () => {
    const result = compile("{ int t; } print t; bool b = 1 + true;");
    expect([1, 2, 3, 4, 5, 6].map((p) => phaseErrorCount(result, p as 1))).toEqual([
      0, 0, 0, 1, 2, 0,
    ]);
    expect(phaseTimeMs(result, 3)).toBe(result.timingsMs.parser);
    expect(phaseTimeMs(result, 4)).toBe(result.timingsMs.semantic);
  });
});
