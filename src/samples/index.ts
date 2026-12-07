/**
 * Sample programs for the UI's sample selector.
 *
 * The source text is loaded straight from tests/programs/*.mini (Vite's
 * `import.meta.glob` with `?raw`), so the UI shows exactly the programs that
 * the golden tests check. Only the title and description live here.
 */

/** What compiling the sample is expected to show. Also the group in the selector. */
export type ExpectedOutcome = "valid" | "lexical" | "syntax" | "semantic";

export interface SampleProgram {
  /** File name without extension, e.g. "valid_manual_sample". */
  id: string;
  title: string;
  /** One line: what the sample demonstrates. */
  description: string;
  source: string;
  expectedOutcome: ExpectedOutcome;
}

/** Group headings, in display order. */
export const SAMPLE_GROUPS: readonly { outcome: ExpectedOutcome; label: string }[] = [
  { outcome: "valid", label: "Valid" },
  { outcome: "lexical", label: "Lexical errors" },
  { outcome: "syntax", label: "Syntax errors" },
  { outcome: "semantic", label: "Semantic errors" },
];

const sources = import.meta.glob<string>("../../tests/programs/*.mini", {
  query: "?raw",
  import: "default",
  eager: true,
});

/** Title and description for each program file, in display order. */
const SAMPLE_INFO: readonly { id: string; title: string; description: string }[] = [
  {
    id: "valid_manual_sample",
    title: "Manual sample (Section 5.5)",
    description: "Declarations, a while loop and an if-else: the lab manual's sample program.",
  },
  {
    id: "valid_manual_tac_example",
    title: "Manual TAC example (Section 4.6)",
    description: "c = a + b * 2: shows temporaries and operator precedence in TAC.",
  },
  {
    id: "valid_nested_scopes",
    title: "Nested scopes",
    description: "Three scope levels with shadowing (warning SEMW01, renamed x_2 in TAC).",
  },
  {
    id: "valid_all_operators",
    title: "All operators",
    description: "Every arithmetic, relational, equality and logical operator.",
  },
  {
    id: "valid_float_widening",
    title: "Float widening",
    description: "int values stored in float variables (implicit int -> float).",
  },
  {
    id: "lex_invalid_char",
    title: "Invalid characters",
    description: "'$', '@' and '#' are reported, skipped, and scanning continues.",
  },
  {
    id: "lex_malformed_number",
    title: "Malformed numbers",
    description: "'12.', '1.2.3' and the identifier '9lives' that starts with a digit.",
  },
  {
    id: "lex_unterminated_comment",
    title: "Unterminated comment",
    description: "A '/*' comment that is never closed, reported where it starts.",
  },
  {
    id: "syn_missing_semicolon",
    title: "Missing semicolons",
    description: "Two missing ';', each reported right after the previous token.",
  },
  {
    id: "syn_missing_paren",
    title: "Missing parentheses",
    description: "Missing ')' and '(' in if, while and a grouped expression.",
  },
  {
    id: "syn_unbalanced_brace",
    title: "Unbalanced braces",
    description: "A block that is never closed before the end of the file.",
  },
  {
    id: "syn_multiple_errors_recovery",
    title: "Multiple syntax errors",
    description: "Panic-mode recovery reports six different errors in one run.",
  },
  {
    id: "sem_undeclared",
    title: "Undeclared variables",
    description: "SEM001: assigning to and printing variables that were never declared.",
  },
  {
    id: "sem_redeclaration",
    title: "Redeclaration",
    description: "SEM002: the same name declared twice in one scope.",
  },
  {
    id: "sem_scope_violation",
    title: "Scope violation",
    description: "SEM003: a block variable used after its block has ended.",
  },
  {
    id: "sem_type_mismatch",
    title: "Type mismatches",
    description: "SEM004/SEM005: int + bool, float % int, bool == int, bool b = 5 + 3.2.",
  },
  {
    id: "sem_invalid_assignment",
    title: "Invalid assignments",
    description: "SEM005: float -> int and bool <-> number assignments.",
  },
  {
    id: "sem_invalid_logical",
    title: "Invalid logical operands",
    description: "SEM007: '&&', '||' and '!' applied to numbers.",
  },
  {
    id: "sem_non_bool_condition",
    title: "Non-boolean conditions",
    description: "SEM006: if/while conditions of type int and float.",
  },
];

/** Maps the file-name prefix to the expected outcome. */
function outcomeOf(id: string): ExpectedOutcome {
  if (id.startsWith("lex_")) return "lexical";
  if (id.startsWith("syn_")) return "syntax";
  if (id.startsWith("sem_")) return "semantic";
  return "valid";
}

export const SAMPLES: readonly SampleProgram[] = SAMPLE_INFO.map((info) => {
  const source = sources[`../../tests/programs/${info.id}.mini`];
  if (source === undefined) {
    throw new Error(`Sample program tests/programs/${info.id}.mini is missing`);
  }
  return { ...info, source: source.replace(/\r\n/g, "\n"), expectedOutcome: outcomeOf(info.id) };
});

/** The sample shown when the page opens. */
export const DEFAULT_SAMPLE: SampleProgram = SAMPLES[0];

export function findSample(id: string): SampleProgram | undefined {
  return SAMPLES.find((sample) => sample.id === id);
}
