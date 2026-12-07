/**
 * Catalogue of every diagnostic code the compiler can produce.
 *
 * Codes are grouped by phase: LEX = lexical, SYN = syntax, SEM = semantic.
 * Each phase adds its codes here when it is implemented, so this file is the
 * one place to look up "what does LEX003 mean?".
 */

/** Lexical (Phase 1) error codes. */
export const LEX_INVALID_CHARACTER = "LEX001";
export const LEX_LONE_AMPERSAND_OR_PIPE = "LEX002";
export const LEX_MALFORMED_NUMBER = "LEX003";
export const LEX_INVALID_IDENTIFIER = "LEX004";
export const LEX_UNTERMINATED_COMMENT = "LEX005";

/** Short title for each code, used in the docs table and the UI. */
export const ERROR_CODE_TITLES: Record<string, string> = {
  [LEX_INVALID_CHARACTER]: "Invalid character",
  [LEX_LONE_AMPERSAND_OR_PIPE]: "Lone '&' or '|'",
  [LEX_MALFORMED_NUMBER]: "Malformed number",
  [LEX_INVALID_IDENTIFIER]: "Identifier starts with a digit",
  [LEX_UNTERMINATED_COMMENT]: "Unterminated block comment",
};
