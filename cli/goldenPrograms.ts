/**
 * The C, C++ and Java golden programs: tests/programs/<mode>/NAME.<ext>,
 * each with NAME.expected.txt next to it. Used by `npm run golden` and by
 * tests/unit/languageGolden.test.ts, so both build the reports the same way.
 *
 * A program that compiles is also run on the VM, with NAME.stdin.txt as its
 * input if that file exists; the report then ends with "Program Output".
 * (The mini golden files in tests/programs/ are unchanged: compile only.)
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { compile, formatFullReport, LANGUAGE_INFO, type Language } from "../src/compiler/index";

/** The modes that have a golden folder. */
export const GOLDEN_LANGUAGES: readonly Language[] = ["c", "cpp", "java"];

/** One golden program. */
export interface GoldenProgram {
  language: Language;
  /** Path of the source file. */
  sourcePath: string;
  /** Path of its .expected.txt report. */
  expectedPath: string;
  /** Path of its input file (it may not exist). */
  stdinPath: string;
}

/** Reads a text file with Windows line endings normalized. */
export function readNormalized(path: string): string {
  return readFileSync(path, "utf8").replace(/\r\n/g, "\n");
}

/** Every golden program of the C, C++ and Java folders under `programsDirectory`. */
export function listGoldenPrograms(programsDirectory: string): GoldenProgram[] {
  const programs: GoldenProgram[] = [];
  for (const language of GOLDEN_LANGUAGES) {
    const directory = join(programsDirectory, language);
    if (!existsSync(directory)) continue;
    const extensions = LANGUAGE_INFO[language].extensions;
    for (const name of readdirSync(directory).sort()) {
      const extension = extensions.find((each) => name.endsWith(each));
      if (extension === undefined) continue;
      const base = join(directory, name.slice(0, -extension.length));
      programs.push({
        language,
        sourcePath: join(directory, name),
        expectedPath: `${base}.expected.txt`,
        stdinPath: `${base}.stdin.txt`,
      });
    }
  }
  return programs;
}

/** The report of a golden program: compiled, and run if it has no compile errors. */
export function goldenReport(program: GoldenProgram): string {
  const source = readNormalized(program.sourcePath);
  const stdin = existsSync(program.stdinPath) ? readNormalized(program.stdinPath) : "";
  const compiled = compile(source, program.language);
  const result =
    compiled.tac === null ? compiled : compile(source, program.language, { run: true, stdin });
  return formatFullReport(result);
}
