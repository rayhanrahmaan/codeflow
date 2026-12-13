/**
 * Golden tests of the C, C++ and Java modes: every program in
 * tests/programs/<mode>/ produces exactly its .expected.txt report, which
 * includes the program's output when it compiles (see cli/goldenPrograms.ts).
 *
 * To regenerate after an INTENDED output change:
 *   npm run golden      (then review the diff before committing)
 */
import { describe, expect, it } from "vitest";
import { fileURLToPath } from "node:url";
import { compile } from "../../src/compiler/index";
import {
  goldenReport,
  listGoldenPrograms,
  readNormalized,
  type GoldenProgram,
} from "../../cli/goldenPrograms";

const programsDirectory = fileURLToPath(new URL("../programs/", import.meta.url));
const programs = listGoldenPrograms(programsDirectory);

/** "c/valid_hello.c": the test name of a program. */
function label(program: GoldenProgram): string {
  const parts = program.sourcePath.split(/[\\/]/);
  return parts.slice(-2).join("/");
}

const cases = programs.map((program) => [label(program), program] as const);

describe("C, C++ and Java golden programs", () => {
  it("has at least 8 C programs, valid and invalid", () => {
    const names = programs.filter((program) => program.language === "c").map(label);
    expect(names.length).toBeGreaterThanOrEqual(8);
    expect(names.filter((name) => name.includes("/valid_")).length).toBeGreaterThanOrEqual(6);
  });

  it("has at least 8 Java programs, valid and invalid", () => {
    const names = programs.filter((program) => program.language === "java").map(label);
    expect(names.length).toBeGreaterThanOrEqual(8);
    expect(names.filter((name) => name.includes("/valid_")).length).toBeGreaterThanOrEqual(6);
  });

  it("has at least 8 C++ programs, valid and invalid", () => {
    const names = programs.filter((program) => program.language === "cpp").map(label);
    expect(names.length).toBeGreaterThanOrEqual(8);
    expect(names.filter((name) => name.includes("/valid_")).length).toBeGreaterThanOrEqual(6);
  });

  it.each(cases)("%s matches its .expected.txt report", (_name, program) => {
    expect(goldenReport(program)).toBe(readNormalized(program.expectedPath));
  });

  it.each(cases)("%s compiles cleanly exactly when its name says valid_", (name, program) => {
    const result = compile(readNormalized(program.sourcePath), program.language);
    expect(result.tac !== null).toBe(name.includes("/valid_"));
  });
});
