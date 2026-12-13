/**
 * Sample programs for the UI's sample selector, one list per language mode.
 *
 * The source text is loaded straight from tests/programs/ (Vite's
 * `import.meta.glob` with `?raw`), so the UI shows exactly the programs that
 * the golden tests check: *.mini for mini, c/*.c, cpp/*.cpp and java/*.java
 * for the other modes. A program's default input comes from its
 * `.stdin.txt` file. Only the titles and descriptions live here.
 */
import type { Language } from "../compiler";

/** What compiling the sample is expected to show. Also the group in the selector. */
export type ExpectedOutcome = "valid" | "lexical" | "syntax" | "semantic" | "unsupported";

export interface SampleProgram {
  /** File name without extension, e.g. "valid_manual_sample". */
  id: string;
  title: string;
  /** One line: what the sample demonstrates. */
  description: string;
  source: string;
  expectedOutcome: ExpectedOutcome;
  /** The language mode the sample is written in. */
  language: Language;
  /** Default input for the Run button ("" if the program reads nothing). */
  stdin: string;
}

/** Group headings, in display order. */
export const SAMPLE_GROUPS: readonly { outcome: ExpectedOutcome; label: string }[] = [
  { outcome: "valid", label: "Valid" },
  { outcome: "lexical", label: "Lexical errors" },
  { outcome: "syntax", label: "Syntax errors" },
  { outcome: "semantic", label: "Semantic errors" },
];

/** SAMPLE_GROUPS plus the C-family group of programs that use unsupported features. */
export const ALL_SAMPLE_GROUPS: readonly { outcome: ExpectedOutcome; label: string }[] = [
  ...SAMPLE_GROUPS,
  { outcome: "unsupported", label: "Not supported (UNS001)" },
];

const sources = import.meta.glob<string>("../../tests/programs/*.mini", {
  query: "?raw",
  import: "default",
  eager: true,
});

/** Title and description of one sample program file. */
interface SampleInfo {
  id: string;
  title: string;
  description: string;
}

/** Title and description for each program file, in display order. */
const SAMPLE_INFO: readonly SampleInfo[] = [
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
  if (id.startsWith("uns_")) return "unsupported";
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
  return {
    ...info,
    source: normalize(source),
    expectedOutcome: outcomeOf(info.id),
    language: "mini",
    stdin: "",
  };
});

/** Unix line endings, so editor offsets match the lexer's columns. */
function normalize(text: string): string {
  return text.replace(/\r\n/g, "\n");
}

/** The C-family program files, keyed by path. */
const familySources = import.meta.glob<string>(
  [
    "../../tests/programs/c/*.c",
    "../../tests/programs/cpp/*.cpp",
    "../../tests/programs/java/*.java",
  ],
  { query: "?raw", import: "default", eager: true },
);

/** Default inputs (`<program>.stdin.txt`), keyed by path. */
const familyInputs = import.meta.glob<string>("../../tests/programs/*/*.stdin.txt", {
  query: "?raw",
  import: "default",
  eager: true,
});

/** The C-family modes, with their folder and file extension under tests/programs/. */
type FamilyLanguage = Exclude<Language, "mini">;
const FAMILY_FILES: Record<FamilyLanguage, { folder: string; extension: string }> = {
  c: { folder: "c", extension: ".c" },
  cpp: { folder: "cpp", extension: ".cpp" },
  java: { folder: "java", extension: ".java" },
};

/**
 * Title and description for each C-family program, in display order.
 */
const FAMILY_SAMPLE_INFO: Record<FamilyLanguage, readonly SampleInfo[]> = {
  c: [
    { id: "valid_hello", title: "Hello, World!", description: "printf with a string and \\n." },
    {
      id: "valid_factorial",
      title: "Factorial",
      description: "A recursive function: fact(n) = n * fact(n - 1).",
    },
    {
      id: "valid_array_sum",
      title: "Array sum",
      description: "An int array with an initializer, a for loop and %.2f.",
    },
    {
      id: "valid_nested_loops",
      title: "Nested loops",
      description: "A multiplication table from two nested for loops.",
    },
    {
      id: "valid_input_sum",
      title: "Two-number input",
      description: "scanf reads two ints from the stdin box, then printf the sum.",
    },
    {
      id: "valid_primes",
      title: "Primes",
      description: "A bool function from <stdbool.h> with break and continue.",
    },
    {
      id: "syn_missing_semicolon",
      title: "Compile error: missing ';'",
      description: "A syntax error, reported and recovered from.",
    },
    {
      id: "sem_format_errors",
      title: "Compile error: format types",
      description: "SEM018 format mismatches, an undeclared variable and a wrong call.",
    },
    {
      id: "uns_unsupported_features",
      title: "Not supported",
      description: "<stdlib.h>, globals, structs, pointers and strings: each one is UNS001.",
    },
  ],
  cpp: [
    { id: "valid_hello", title: "Hello, World!", description: "cout with a string and endl." },
    {
      id: "valid_factorial",
      title: "Factorial",
      description: "A recursive function: fact(n) = n * fact(n - 1).",
    },
    {
      id: "valid_array_sum",
      title: "Array sum",
      description: "An int array with an initializer, a for loop and a double average.",
    },
    {
      id: "valid_nested_loops",
      title: "Nested loops",
      description: "A multiplication table from two nested for loops.",
    },
    {
      id: "valid_input_sum",
      title: "Two-number input",
      description: "cin >> a >> b reads two ints from the stdin box.",
    },
    {
      id: "valid_averages",
      title: "Averages (std::)",
      description: "No using line: std::cout, std::cin and std::endl in full.",
    },
    {
      id: "syn_missing_semicolon",
      title: "Compile error: missing ';'",
      description: "A syntax error, reported and recovered from.",
    },
    {
      id: "sem_stream_errors",
      title: "Compile error: streams",
      description: "cout without std, printing void, an undeclared variable and a wrong call.",
    },
    {
      id: "uns_unsupported_features",
      title: "Not supported",
      description: "<vector>, globals, classes, references and string: each one is UNS001.",
    },
  ],
  java: [
    {
      id: "valid_hello",
      title: "Hello, World!",
      description: "System.out.println inside class Main.",
    },
    {
      id: "valid_factorial",
      title: "Factorial",
      description: "A recursive static method: fact(n) = n * fact(n - 1).",
    },
    {
      id: "valid_array_sum",
      title: "Array sum",
      description: "An int[] with an initializer, marks.length and a for loop.",
    },
    {
      id: "valid_nested_loops",
      title: "Nested loops",
      description: "A multiplication table from two nested for loops.",
    },
    {
      id: "valid_input_sum",
      title: "Two-number input",
      description: "A Scanner reads two ints from the stdin box.",
    },
    {
      id: "valid_grades",
      title: "Grades",
      description: "nextDouble and nextBoolean into a double[], and Java double printing.",
    },
    {
      id: "syn_missing_semicolon",
      title: "Compile error: missing ';'",
      description: "A syntax error, reported and recovered from.",
    },
    {
      id: "sem_type_errors",
      title: "Compile error: types",
      description: "Type errors, a missing import and an assignment to a final variable.",
    },
    {
      id: "uns_unsupported_features",
      title: "Not supported",
      description: "ArrayList, fields, instance methods, String and Math: each one is UNS001.",
    },
  ],
};

/** Loads one C-family sample from tests/programs/<folder>/. */
function loadFamilySample(language: FamilyLanguage, info: SampleInfo): SampleProgram {
  const { folder, extension } = FAMILY_FILES[language];
  const base = `../../tests/programs/${folder}/${info.id}`;
  const source = familySources[`${base}${extension}`];
  if (source === undefined) {
    throw new Error(`Sample program tests/programs/${folder}/${info.id}${extension} is missing`);
  }
  const stdin = familyInputs[`${base}.stdin.txt`] ?? "";
  return {
    ...info,
    source: normalize(source),
    expectedOutcome: outcomeOf(info.id),
    language,
    stdin: normalize(stdin).trimEnd(),
  };
}

/** The samples of every language mode. Mini's list is SAMPLES. */
export const LANGUAGE_SAMPLES: Record<Language, readonly SampleProgram[]> = {
  mini: SAMPLES,
  c: FAMILY_SAMPLE_INFO.c.map((info) => loadFamilySample("c", info)),
  cpp: FAMILY_SAMPLE_INFO.cpp.map((info) => loadFamilySample("cpp", info)),
  java: FAMILY_SAMPLE_INFO.java.map((info) => loadFamilySample("java", info)),
};

/** The sample shown when the page opens. */
export const DEFAULT_SAMPLE: SampleProgram = SAMPLES[0];

/** The first sample of a mode: what the editor shows after switching to it. */
export function firstSample(language: Language): SampleProgram {
  return LANGUAGE_SAMPLES[language][0];
}

/** Finds a sample by id: in mini by default, or in the given mode. */
export function findSample(id: string, language: Language = "mini"): SampleProgram | undefined {
  return LANGUAGE_SAMPLES[language].find((sample) => sample.id === id);
}
