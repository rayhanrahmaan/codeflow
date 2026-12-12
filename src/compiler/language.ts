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
