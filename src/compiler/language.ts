/**
 * Language modes.
 *
 * The compiler accepts one source language per compilation. Every mode runs
 * the same six phases and produces the same AST and TAC node types; only the
 * front-end rules differ (keywords, entry point, input/output forms).
 *
 *   mini - the original lab mini-language (int, float, bool, if, while, print)
 *   c    - a practical subset of C       (see docs/language-support.md)
 *   cpp  - a practical subset of C++     (see docs/language-support.md)
 *   java - a practical subset of Java    (see docs/language-support.md)
 *
 * Each mode is a SUBSET of the real language, not the full language.
 */

/** Every language mode, in the order the UI shows them. */
export const LANGUAGES = ["mini", "c", "cpp", "java"] as const;

/** One language mode, e.g. "mini" or "cpp". */
export type Language = (typeof LANGUAGES)[number];

/** The mode used when the caller does not name one. Keeps old callers unchanged. */
export const DEFAULT_LANGUAGE: Language = "mini";

/** Display and file-name details for one language mode. */
export interface LanguageInfo {
  /** Label shown in the UI and in error messages, e.g. "C++". */
  displayName: string;
  /** File name shown on the editor tab, e.g. "main.cpp". */
  fileName: string;
  /** File extensions the CLI recognises for this mode, with the dot. */
  extensions: readonly string[];
}

/** Details for every mode. */
export const LANGUAGE_INFO: Record<Language, LanguageInfo> = {
  mini: { displayName: "Mini", fileName: "program.mini", extensions: [".mini"] },
  c: { displayName: "C", fileName: "main.c", extensions: [".c"] },
  cpp: { displayName: "C++", fileName: "main.cpp", extensions: [".cpp", ".cc", ".cxx"] },
  java: { displayName: "Java", fileName: "Main.java", extensions: [".java"] },
};

/** Type guard: true if `value` names a language mode. */
export function isLanguage(value: string): value is Language {
  return (LANGUAGES as readonly string[]).includes(value);
}

/**
 * The mode for a file path, chosen by its extension (case-insensitive).
 * Returns null if the extension belongs to no mode.
 */
export function languageForPath(path: string): Language | null {
  const lower = path.toLowerCase();
  for (const language of LANGUAGES) {
    if (LANGUAGE_INFO[language].extensions.some((extension) => lower.endsWith(extension))) {
      return language;
    }
  }
  return null;
}

/**
 * The front-end rules that differ between modes. Every phase reads these
 * flags instead of testing the language name, so each rule is stated once.
 */
export interface LanguageRules {
  /**
   * The C-family syntax shared by C, C++ and Java: `for`, `do`/`while`,
   * `break`, `continue`, `++ --`, `+= -= *= /= %=`, `char`, `double`,
   * character literals, several variables in one declaration, assignment as
   * an expression, left-associative relational operators and short-circuit
   * `&&`/`||`. False only for mini, which keeps its original grammar.
   */
  extendedSyntax: boolean;
  /**
   * C and C++: `bool` and `char` are small integers, any number is a valid
   * condition or logical operand, and narrowing (e.g. double -> int) is
   * allowed with a warning. False for mini and Java (strict typing).
   */
  cStyleTypes: boolean;
  /** Java: `%` also works on float and double. */
  floatModulo: boolean;
  /** Type of a literal such as `2.5`: float in mini, double in C, C++ and Java. */
  floatLiteralType: "float" | "double";
  /** How the boolean type is written in messages: `bool`, or `boolean` in Java. */
  boolName: "bool" | "boolean";
  /**
   * What the top level of a program holds:
   *   statements  any statement (mini)
   *   functions   only `#include` lines (and C++'s `using namespace std;`)
   *               and function definitions (C, C++): no global variables, no
   *               statements outside functions
   *   class       only `import` lines and one `public class Main { ... }`
   *               holding static methods (Java)
   */
  topLevel: "statements" | "functions" | "class";
  /** True if the program must define a main function (C, C++, Java). */
  requiresMain: boolean;
  /** How main is written in messages, e.g. "int main(void)". */
  mainSignature: string;
  /** The return type main must have: int in C and C++, void in Java. */
  mainReturnType: "int" | "void";
  /** True if `main` may end without `return` and then returns 0 (C, C++). */
  implicitMainReturn: boolean;
  /**
   * How a program prints and reads:
   *   print   mini's `print e;` statement (no input)
   *   printf  C's printf and scanf (needs <stdio.h>)
   *   stream  C++'s `cout << ...` and `cin >> ...` (needs <iostream>)
   *   println Java's `System.out.println(...)` / `print(...)` and the
   *           Scanner methods (Scanner needs `import java.util.Scanner;`)
   */
  io: "print" | "printf" | "stream" | "println";
  /** Headers that `#include` accepts, without < >. Empty: no preprocessor lines at all. */
  allowedHeaders: readonly string[];
  /** Header that the I/O statements need (stdio.h, iostream), or null. */
  ioHeader: string | null;
  /** Header that `bool`, `true` and `false` need (C: stdbool.h), or null. */
  boolHeader: string | null;
  /**
   * C and C++: the lexer turns a single `&` into a token, so the parser can
   * accept `&x` in scanf and explain that pointers are not supported.
   */
  pointerSyntax: boolean;
  /**
   * C++: cout, cin and endl live in namespace std, so they need
   * `using namespace std;` or the prefix `std::`.
   */
  stdNamespace: boolean;
}

/** The rules of every mode. */
export const LANGUAGE_RULES: Record<Language, LanguageRules> = {
  mini: {
    extendedSyntax: false,
    cStyleTypes: false,
    floatModulo: false,
    floatLiteralType: "float",
    boolName: "bool",
    topLevel: "statements",
    requiresMain: false,
    mainSignature: "",
    mainReturnType: "int",
    implicitMainReturn: false,
    io: "print",
    allowedHeaders: [],
    ioHeader: null,
    boolHeader: null,
    pointerSyntax: false,
    stdNamespace: false,
  },
  c: {
    extendedSyntax: true,
    cStyleTypes: true,
    floatModulo: false,
    floatLiteralType: "double",
    boolName: "bool",
    topLevel: "functions",
    requiresMain: true,
    mainSignature: "int main(void)",
    mainReturnType: "int",
    implicitMainReturn: true,
    io: "printf",
    allowedHeaders: ["stdio.h", "stdbool.h"],
    ioHeader: "stdio.h",
    boolHeader: "stdbool.h",
    pointerSyntax: true,
    stdNamespace: false,
  },
  cpp: {
    extendedSyntax: true,
    cStyleTypes: true,
    floatModulo: false,
    floatLiteralType: "double",
    boolName: "bool",
    topLevel: "functions",
    requiresMain: true,
    mainSignature: "int main()",
    mainReturnType: "int",
    implicitMainReturn: true,
    io: "stream",
    allowedHeaders: ["iostream"],
    ioHeader: "iostream",
    boolHeader: null,
    pointerSyntax: true,
    stdNamespace: true,
  },
  java: {
    extendedSyntax: true,
    cStyleTypes: false,
    floatModulo: true,
    floatLiteralType: "double",
    boolName: "boolean",
    topLevel: "class",
    requiresMain: true,
    mainSignature: "public static void main(String[] args)",
    mainReturnType: "void",
    implicitMainReturn: false,
    io: "println",
    allowedHeaders: [],
    ioHeader: null,
    boolHeader: null,
    pointerSyntax: false,
    stdNamespace: false,
  },
};
