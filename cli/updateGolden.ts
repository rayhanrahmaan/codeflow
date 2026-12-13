/**
 * Regenerates the golden files:
 *   - for every tests/programs/NAME.mini it writes NAME.expected.txt with the
 *     CLI report for that program (compile only);
 *   - for every C, C++ and Java program in tests/programs/<mode>/ it writes
 *     NAME.expected.txt with the report plus the program's output (see
 *     cli/goldenPrograms.ts).
 *
 *   npm run golden
 *
 * Run this ONLY after an intended change to the compiler's output, then
 * review the diff of the .expected.txt files before committing.
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { compile, formatReport } from "../src/compiler/index";
import { goldenReport, listGoldenPrograms } from "./goldenPrograms";

const directory = join("tests", "programs");
const programs = readdirSync(directory).filter((name) => name.endsWith(".mini"));

for (const name of programs) {
  const source = readFileSync(join(directory, name), "utf8").replace(/\r\n/g, "\n");
  const expectedPath = join(directory, name.replace(/\.mini$/, ".expected.txt"));
  writeFileSync(expectedPath, formatReport(compile(source)));
  console.log(`wrote ${expectedPath}`);
}

const languagePrograms = listGoldenPrograms(directory);
for (const program of languagePrograms) {
  writeFileSync(program.expectedPath, goldenReport(program));
  console.log(`wrote ${program.expectedPath}`);
}
console.log(`${programs.length + languagePrograms.length} golden file(s) updated.`);
