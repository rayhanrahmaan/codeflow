/**
 * Tests for the shared Diagnostic helpers.
 */
import { describe, expect, it } from "vitest";
import {
  createDiagnostic,
  formatDiagnostic,
  sortDiagnostics,
} from "../../src/compiler/diagnostics/diagnostic";

describe("diagnostics", () => {
  it("formats each phase and severity in the manual's style", () => {
    expect(
      formatDiagnostic(
        createDiagnostic("lexical", "error", "LEX001", "Invalid character '@'", 3, 5),
      ),
    ).toBe("[Line 3:5] Lexical Error LEX001: Invalid character '@'");
    expect(
      formatDiagnostic(createDiagnostic("syntax", "error", "SYN001", "Expected ';'", 2, 1)),
    ).toBe("[Line 2:1] Syntax Error SYN001: Expected ';'");
    expect(
      formatDiagnostic(
        createDiagnostic("semantic", "error", "SEM001", "Undeclared variable 'z'", 7, 5),
      ),
    ).toBe("[Line 7:5] Semantic Error SEM001: Undeclared variable 'z'");
    expect(
      formatDiagnostic(createDiagnostic("semantic", "warning", "SEMW01", "Shadowing", 4, 9)),
    ).toBe("[Line 4:9] Semantic Warning SEMW01: Shadowing");
  });

  it("sorts by line, then column, without changing the input array", () => {
    const input = [
      createDiagnostic("semantic", "error", "C", "c", 5, 1),
      createDiagnostic("lexical", "error", "B", "b", 2, 9),
      createDiagnostic("syntax", "error", "A", "a", 2, 3),
    ];
    expect(sortDiagnostics(input).map((d) => d.code)).toEqual(["A", "B", "C"]);
    expect(input.map((d) => d.code)).toEqual(["C", "B", "A"]);
  });
});
