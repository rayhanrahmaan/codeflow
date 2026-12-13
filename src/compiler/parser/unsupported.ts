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

/** Keywords, library names and C functions of C++ outside the subset. */
const CPP_UNSUPPORTED: readonly (readonly [string, string, "is" | "are"])[] = [
  ["class", "Classes", "are"],
  ["struct", "Structs", "are"],
  ["union", "Unions", "are"],
  ["enum", "Enums", "are"],
  ["typedef", "typedef", "is"],
  ["template", "Templates", "are"],
  ["typename", "Templates", "are"],
  ["namespace", "Namespaces other than 'using namespace std;'", "are"],
  ["new", "Dynamic memory (new, delete)", "is"],
  ["delete", "Dynamic memory (new, delete)", "is"],
  ["nullptr", "Pointers", "are"],
  ["this", "Classes", "are"],
  ["string", "The type 'string'", "is"],
  ["vector", "The type 'vector'", "is"],
  ["auto", "The type 'auto'", "is"],
  ["const", "Constants declared with 'const'", "are"],
  ["static", "The 'static' storage class", "is"],
  ["long", "The type 'long'", "is"],
  ["short", "The type 'short'", "is"],
  ["unsigned", "Unsigned types", "are"],
  ["signed", "The 'signed' type modifier", "is"],
  ["sizeof", "The 'sizeof' operator", "is"],
  ["switch", "The 'switch' statement", "is"],
  ["case", "The 'switch' statement", "is"],
  ["goto", "goto", "is"],
  ["try", "Exceptions", "are"],
  ["catch", "Exceptions", "are"],
  ["throw", "Exceptions", "are"],
  ["printf", "printf in C++ mode (use cout)", "is"],
  ["scanf", "scanf in C++ mode (use cin)", "is"],
  ["cerr", "The stream 'cerr' (use cout)", "is"],
  ["getline", "getline (strings)", "is"],
  ["setw", "Stream manipulators such as setw", "are"],
  ["setprecision", "Stream manipulators such as setprecision", "are"],
  ["fixed", "Stream manipulators such as fixed", "are"],
  ["malloc", "Dynamic memory (malloc, free)", "is"],
  ["free", "Dynamic memory (malloc, free)", "is"],
  ["sqrt", "Math library functions such as sqrt", "are"],
  ["pow", "Math library functions such as pow", "are"],
  ["abs", "Library functions such as abs", "are"],
  ["max", "Library functions such as max", "are"],
  ["min", "Library functions such as min", "are"],
  ["swap", "Library functions such as swap", "are"],
  ["sort", "Library functions such as sort", "are"],
  ["rand", "Random numbers (rand, srand)", "are"],
  ["srand", "Random numbers (rand, srand)", "are"],
  ["exit", "The function 'exit' (return from main instead)", "is"],
];

/**
 * Words of Java outside the subset. `System`, `Scanner`, `final`, `new`
 * (in `new int[n]` and `new Scanner(System.in)`) and the class header words
 * are handled by the Java parser before this table is consulted.
 */
const JAVA_UNSUPPORTED: readonly (readonly [string, string, "is" | "are"])[] = [
  ["String", "String variables", "are"],
  ["StringBuilder", "The class StringBuilder", "is"],
  ["Math", "The Math class (Math.max, Math.sqrt, ...)", "is"],
  ["Integer", "Wrapper classes such as Integer", "are"],
  ["Double", "Wrapper classes such as Double", "are"],
  ["Boolean", "Wrapper classes such as Boolean", "are"],
  ["Character", "Wrapper classes such as Character", "are"],
  ["ArrayList", "Collections such as ArrayList", "are"],
  ["List", "Collections such as List", "are"],
  ["HashMap", "Collections such as HashMap", "are"],
  ["Arrays", "The class Arrays", "is"],
  ["Random", "Random numbers (Random)", "are"],
  [
    "new",
    "Creating objects with 'new' (only new int[n] in an array declaration and new Scanner(System.in))",
    "is",
  ],
  ["null", "The value 'null'", "is"],
  ["this", "The 'this' reference", "is"],
  ["super", "The 'super' reference", "is"],
  ["class", "Classes other than Main", "are"],
  ["interface", "Interfaces", "are"],
  ["enum", "Enums", "are"],
  ["record", "Records", "are"],
  ["extends", "Inheritance", "is"],
  ["implements", "Interfaces", "are"],
  ["instanceof", "The 'instanceof' operator", "is"],
  ["static", "The 'static' modifier inside a method", "is"],
  ["public", "Access modifiers inside a method", "are"],
  ["private", "Access modifiers inside a method", "are"],
  ["protected", "Access modifiers inside a method", "are"],
  ["var", "The type 'var'", "is"],
  ["long", "The type 'long'", "is"],
  ["short", "The type 'short'", "is"],
  ["byte", "The type 'byte'", "is"],
  ["switch", "The 'switch' statement", "is"],
  ["case", "The 'switch' statement", "is"],
  ["try", "Exceptions", "are"],
  ["catch", "Exceptions", "are"],
  ["finally", "Exceptions", "are"],
  ["throw", "Exceptions", "are"],
  ["throws", "Exceptions", "are"],
  ["package", "Packages", "are"],
  [`import`, "An import inside the class", "is"], // template literal: see IMPORT_WORD in javaParser.ts
  ["goto", "goto", "is"],
  ["const", "The keyword 'const' (use final)", "is"],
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
  cpp: table(CPP_UNSUPPORTED),
  java: table(JAVA_UNSUPPORTED),
};
