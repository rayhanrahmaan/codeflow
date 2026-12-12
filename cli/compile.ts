/**
 * Command-line driver.
 *
 *   npm run compile -- path/to/file.mini
 *   npm run compile -- path/to/main.c --run --stdin "3 4"
 *
 * The language mode comes from the file extension (.mini, .c, .cpp, .java);
 * an unknown extension is compiled as mini.
 *
 * Runs all six phases and prints the token table, syntax errors, AST, symbol
 * table, semantic checklist and diagnostics, and the TAC.
 *
 * Options:
 *   --run               also run the program on the TAC virtual machine and
 *                       print its output, runtime errors and step count
 *   --stdin "text"      the program's input (implies --run)
 *   --stdin-file path   read the program's input from a file (implies --run)
 *   --max-steps N       stop the program after N instructions (default 1,000,000)
 *
 * Exit codes: 0 = compiled (and ran) without errors, 1 = the program has
 * compile errors, 2 = usage problem (bad arguments or unreadable file),
 * 3 = the program stopped with a runtime error.
 */
import { readFileSync } from "node:fs";
import {
  allErrors,
  compile,
  formatReport,
  formatRunResult,
  languageForPath,
  type CompileOptions,
} from "../src/compiler/index";

const USAGE =
  'Usage: npm run compile -- <file> [--run] [--stdin "text" | --stdin-file <path>] [--max-steps N]';

/** Parsed command line. */
interface Arguments {
  path: string;
  options: CompileOptions;
}

/** Reads a whole file, or returns null (after printing why) if it cannot. */
function readText(path: string): string | null {
  try {
    return readFileSync(path, "utf8");
  } catch {
    console.error(`Cannot read file '${path}'`);
    return null;
  }
}

/** Parses the arguments, or returns null (after printing the problem). */
function parseArguments(args: readonly string[]): Arguments | null {
  let path: string | null = null;
  const options: CompileOptions = {};
  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    const value = args[index + 1];
    if (arg === "--run") {
      options.run = true;
    } else if ((arg === "--stdin" || arg === "--stdin-file") && value !== undefined) {
      const text = arg === "--stdin" ? value : readText(value);
      if (text === null) return null;
      options.run = true;
      options.stdin = text;
      index++;
    } else if (arg === "--max-steps" && value !== undefined && Number(value) > 0) {
      options.maxSteps = Math.floor(Number(value));
      index++;
    } else if (!arg.startsWith("--") && path === null) {
      path = arg;
    } else {
      console.error(`Unknown or incomplete option '${arg}'\n${USAGE}`);
      return null;
    }
  }
  if (path === null) {
    console.error(USAGE);
    return null;
  }
  return { path, options };
}

function main(args: readonly string[]): number {
  const parsed = parseArguments(args);
  if (parsed === null) return 2;
  const source = readText(parsed.path);
  if (source === null) return 2;

  const result = compile(source, languageForPath(parsed.path) ?? "mini", parsed.options);
  process.stdout.write(`Compiling ${parsed.path}\n\n`);
  process.stdout.write(formatReport(result));
  if (result.run !== undefined) {
    process.stdout.write("\n" + formatRunResult(result.run));
  }
  if (allErrors(result).length > 0) return 1;
  return result.run !== undefined && result.run.errors.length > 0 ? 3 : 0;
}

process.exitCode = main(process.argv.slice(2));
