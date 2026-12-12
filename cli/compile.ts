/**
 * Command-line driver.
 *
 *   npm run compile -- path/to/file.mini
 *
 * The language mode comes from the file extension (.mini, .c, .cpp, .java);
 * an unknown extension is compiled as mini.
 *
 * Runs all six phases and prints the token table, syntax errors, AST, symbol
 * table, semantic checklist and diagnostics, and the TAC.
 *
 * Exit codes: 0 = compiled without errors, 1 = the program has errors,
 * 2 = usage problem (missing argument or unreadable file).
 */
import { readFileSync } from "node:fs";
import { allErrors, compile, formatReport, languageForPath } from "../src/compiler/index";

function main(args: readonly string[]): number {
  if (args.length !== 1) {
    console.error("Usage: npm run compile -- <file.mini>");
    return 2;
  }

  const path = args[0];
  let source: string;
  try {
    source = readFileSync(path, "utf8");
  } catch {
    console.error(`Cannot read file '${path}'`);
    return 2;
  }

  const result = compile(source, languageForPath(path) ?? "mini");
  process.stdout.write(`Compiling ${path}\n\n`);
  process.stdout.write(formatReport(result));
  return allErrors(result).length > 0 ? 1 : 0;
}

process.exitCode = main(process.argv.slice(2));
