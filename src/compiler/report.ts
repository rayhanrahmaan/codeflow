/**
 * Plain-text report of a whole compilation: one section per phase.
 *
 * Used by the CLI (`npm run compile -- file.mini`) and by the golden tests
 * (tests/programs/*.expected.txt), so the CLI output and the golden files can
 * never disagree. The report contains no timings, so it is deterministic.
 */
import { printAst } from "./ast/astPrinter";
import { formatTacInstruction } from "./codegen/tacPrinter";
import type { TacInstruction } from "./codegen/tacTypes";
import { formatDiagnostic, type Diagnostic } from "./diagnostics/diagnostic";
import { allErrors, PHASE_NAMES, type CompilationResult, type PhaseNumber } from "./pipeline";
import { formatCount, formatRuntimeError, type RunResult } from "./vm/vm";

/**
 * The "Program Output" section printed by the CLI after `--run`:
 * stdout, then any runtime error, then the step count.
 */
export function formatRunResult(run: RunResult): string {
  const trimmed = run.stdout.endsWith("\n") ? run.stdout.slice(0, -1) : run.stdout;
  const output = run.stdout === "" ? "(no output)" : trimmed;
  const steps = `${formatCount(run.steps)} instruction(s)`;
  const status =
    run.errors.length === 0
      ? `Finished normally after ${steps}.`
      : [...run.errors.map(formatRuntimeError), `Stopped after ${steps}.`].join("\n");
  return [heading("Program Output"), output, "", status].join("\n") + "\n";
}

/**
 * The report plus, if the program was run, its "Program Output" section:
 * exactly what the CLI prints for `--run`, and what the C, C++ and Java
 * golden files hold.
 */
export function formatFullReport(result: CompilationResult): string {
  const report = formatReport(result);
  return result.run === undefined ? report : `${report}\n${formatRunResult(result.run)}`;
}

/** Builds the full multi-section report. Ends with a newline. */
export function formatReport(result: CompilationResult): string {
  const sections = [
    lexicalSection(result),
    syntaxSection(result),
    astSection(result),
    symbolTableSection(result),
    semanticSection(result),
    tacSection(result),
    summarySection(result),
  ];
  return sections.join("\n\n") + "\n";
}

function heading(title: string): string {
  const rule = "=".repeat(64);
  return `${rule}\n ${title}\n${rule}`;
}

/** Left-aligned text table: every column is as wide as its widest cell. */
export function formatTable(header: readonly string[], rows: readonly string[][]): string {
  const widths = header.map((title, column) =>
    Math.max(title.length, ...rows.map((row) => row[column].length)),
  );
  const formatRow = (cells: readonly string[]): string =>
    cells
      .map((cell, column) => cell.padEnd(widths[column]))
      .join("  ")
      .trimEnd();
  const separator = widths.map((width) => "-".repeat(width)).join("  ");
  return [formatRow(header), separator, ...rows.map(formatRow)].join("\n");
}

function diagnosticLines(diagnostics: readonly Diagnostic[], whenEmpty: string): string {
  return diagnostics.length === 0 ? whenEmpty : diagnostics.map(formatDiagnostic).join("\n");
}

function lexicalSection(result: CompilationResult): string {
  const rows = result.tokens.map((token, index) => [
    String(index + 1),
    token.type,
    token.type === "EOF" ? "<EOF>" : token.lexeme,
    `${token.line}:${token.column}`,
  ]);
  return [
    heading("Phase 1: Lexical Analysis (tokens)"),
    formatTable(["#", "Token Type", "Lexeme", "Line:Col"], rows),
    "",
    diagnosticLines(result.lexicalErrors, "No lexical errors."),
  ].join("\n");
}

function syntaxSection(result: CompilationResult): string {
  const status =
    result.syntaxErrors.length === 0
      ? "Syntax valid: program conforms to the grammar."
      : `${result.syntaxErrors.length} syntax error(s); panic-mode recovery continued after each:`;
  const lines = [heading("Phase 2: Syntax Analysis"), status];
  if (result.syntaxErrors.length > 0) {
    lines.push(diagnosticLines(result.syntaxErrors, ""));
  }
  return lines.join("\n");
}

function astSection(result: CompilationResult): string {
  const note =
    result.syntaxErrors.length > 0
      ? "(partial: statements that could not be parsed are omitted)\n"
      : "";
  const tree = result.ast === null ? "(no AST)" : printAst(result.ast);
  return `${heading("Phase 3: Abstract Syntax Tree")}\n${note}${tree}`;
}

function symbolTableSection(result: CompilationResult): string {
  const { scopes } = result.symbolTable;
  const scopeLines = scopes.map((scope) => {
    const parent = scope.parentId === null ? "none" : `#${scope.parentId}`;
    const lines =
      scope.closeLine === null
        ? `from line ${scope.openLine}`
        : `lines ${scope.openLine}-${scope.closeLine}`;
    const kind = scopeKind(scope.id, scope.functionName);
    return `Scope #${scope.id} (${kind}, level ${scope.level}, parent ${parent}, ${lines}): ${scope.entries.length} variable(s)`;
  });
  const rows = scopes.flatMap((scope) =>
    scope.entries.map((entry) => [
      entry.name,
      (entry.isFinal === true ? "final " : "") +
        (entry.arraySize === undefined ? entry.type : `${entry.type}[${entry.arraySize}]`),
      String(entry.scopeId),
      String(entry.nestingLevel),
      entry.parentScopeId === null ? "-" : String(entry.parentScopeId),
      String(entry.lineDeclared),
    ]),
  );
  const table =
    rows.length === 0
      ? "(no variables declared)"
      : formatTable(
          ["Name", "Type", "Scope ID", "Nesting Level", "Parent Scope", "Line Declared"],
          rows,
        );
  const sections = [heading("Phase 4: Symbol Table"), ...scopeLines, "", table];
  return [...sections, ...functionLines(result)].join("\n");
}

/** "global", "block", or "function main" for a scope in the report. */
function scopeKind(id: number, functionName: string | undefined): string {
  if (id === 0) return "global";
  return functionName === undefined ? "block" : `function ${functionName}`;
}

/** The function table (C, C++, Java), or nothing when there are no functions. */
function functionLines(result: CompilationResult): string[] {
  if (result.functions.length === 0) return [];
  const rows = result.functions.map((fn) => [
    fn.name,
    fn.returnType,
    fn.params.map((param) => `${param.type} ${param.name}`).join(", ") || "(none)",
    String(fn.lineDeclared),
  ]);
  return ["", "Functions:", formatTable(["Name", "Returns", "Parameters", "Line Declared"], rows)];
}

function semanticSection(result: CompilationResult): string {
  const checklist = result.checklist.map((check) => {
    const mark = check.passed ? "[PASS]" : `[FAIL] ${check.count} error(s)`;
    return `${check.code} ${check.rule.padEnd(32)} ${mark}`;
  });
  return [
    heading("Phase 5: Semantic Analysis"),
    "Validation checklist:",
    ...checklist,
    "",
    "Errors:",
    diagnosticLines(result.semanticErrors, "(none)"),
    "",
    "Warnings:",
    diagnosticLines(result.semanticWarnings, "(none)"),
  ].join("\n");
}

/** TAC instructions printed at column 0: labels and function boundaries. */
const UNINDENTED_TAC: readonly TacInstruction["kind"][] = ["Label", "FunctionBegin", "FunctionEnd"];

function tacSection(result: CompilationResult): string {
  const title = heading("Phase 6: Three-Address Code");
  if (result.tac === null) {
    return `${title}\n${result.tacSkippedReason ?? "TAC generation skipped."}`;
  }
  if (result.tac.length === 0) {
    return `${title}\n(no instructions)`;
  }
  const lines = result.tac.map((instruction, index) => {
    const number = String(index + 1).padStart(3, "0");
    const text = formatTacInstruction(instruction);
    const indented = UNINDENTED_TAC.includes(instruction.kind) ? text : `    ${text}`;
    return `${number}  ${indented.padEnd(28)} ; line ${instruction.sourceLine}`;
  });
  return `${title}\n${lines.join("\n")}`;
}

function summarySection(result: CompilationResult): string {
  const phases = ([1, 2, 3, 4, 5, 6] as const).map(
    (phase: PhaseNumber) =>
      `${phase}. ${PHASE_NAMES[phase].padEnd(13)} ${result.phaseStatus[phase]}`,
  );
  const errors = allErrors(result).length;
  const warnings = result.semanticWarnings.length;
  const verdict =
    errors === 0
      ? `Compilation succeeded with ${warnings} warning(s).`
      : `Compilation failed: ${errors} error(s), ${warnings} warning(s).`;
  return [heading("Summary"), ...phases, "", verdict].join("\n");
}
