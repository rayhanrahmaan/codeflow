/**
 * Words of the real languages that this compiler's subset does not support.
 *
 * The lexer reads them as ordinary identifiers (they are not keywords of the
 * subset), and the parser checks this table when such an identifier starts
 * a statement or appears in an expression. Then it reports UNS001,
 * "... not supported in this compiler (C mode)", instead of a confusing
 * syntax error. Mini has no entries, so in mini these remain plain names.
 */
import type { Language } from "../language";

/** What an unsupported word stands for, used as the subject of the UNS001 message. */
export interface UnsupportedFeature {
  feature: string;
  /** "is" or "are", to agree with `feature`. */
  verb: "is" | "are";
}

/** Keywords and library functions of C outside the subset. */
const C_UNSUPPORTED: readonly (readonly [string, string, "is" | "are"])[] = [
  ["struct", "Structs", "are"],
  ["union", "Unions", "are"],
  ["enum", "Enums", "are"],
  ["typedef", "typedef", "is"],
  ["switch", "The 'switch' statement", "is"],
  ["case", "The 'switch' statement", "is"],
  ["goto", "goto", "is"],
  ["sizeof", "The 'sizeof' operator", "is"],
  ["long", "The type 'long'", "is"],
  ["short", "The type 'short'", "is"],
  ["unsigned", "Unsigned types", "are"],
  ["signed", "The 'signed' type modifier", "is"],
  ["const", "Constants declared with 'const'", "are"],
  ["static", "The 'static' storage class", "is"],
  ["extern", "The 'extern' storage class", "is"],
  ["malloc", "Dynamic memory (malloc, calloc, realloc, free)", "is"],
  ["calloc", "Dynamic memory (malloc, calloc, realloc, free)", "is"],
  ["realloc", "Dynamic memory (malloc, calloc, realloc, free)", "is"],
  ["free", "Dynamic memory (malloc, calloc, realloc, free)", "is"],
  ["strlen", "String functions such as strlen", "are"],
  ["strcpy", "String functions such as strcpy", "are"],
  ["strcmp", "String functions such as strcmp", "are"],
  ["strcat", "String functions such as strcat", "are"],
  ["puts", "The function 'puts' (use printf)", "is"],
  ["putchar", "The function 'putchar' (use printf with %c)", "is"],
  ["getchar", "The function 'getchar' (use scanf with %c)", "is"],
  ["gets", "The function 'gets' (use scanf)", "is"],
  ["fgets", "File and string input such as fgets", "is"],
  ["fprintf", "File output such as fprintf", "is"],
  ["sprintf", "String formatting with sprintf", "is"],
  ["fopen", "Files", "are"],
  ["sqrt", "Math library functions such as sqrt", "are"],
  ["pow", "Math library functions such as pow", "are"],
  ["abs", "Library functions such as abs", "are"],
  ["rand", "Random numbers (rand, srand)", "are"],
  ["srand", "Random numbers (rand, srand)", "are"],
  ["exit", "The function 'exit' (return from main instead)", "is"],
];

function table(
  entries: readonly (readonly [string, string, "is" | "are"])[],
): ReadonlyMap<string, UnsupportedFeature> {
  return new Map(entries.map(([word, feature, verb]) => [word, { feature, verb }]));
}

/** The unsupported words of each mode. */
export const UNSUPPORTED_WORDS: Record<Language, ReadonlyMap<string, UnsupportedFeature>> = {
  mini: new Map(),
  c: table(C_UNSUPPORTED),
  cpp: new Map(),
  java: new Map(),
};
