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
/** C, C++, Java only: empty, unterminated or multi-character literal, or a bad escape. */
export const LEX_MALFORMED_CHAR = "LEX006";

/** Syntax (Phase 2) error codes. */
export const SYN_MISSING_SEMICOLON = "SYN001";
export const SYN_MISSING_PAREN = "SYN002";
export const SYN_MISSING_BRACE = "SYN003";
export const SYN_EXPECTED_EXPRESSION = "SYN004";
export const SYN_INVALID_STATEMENT_START = "SYN005";
export const SYN_CHAINED_RELATIONAL = "SYN006";
export const SYN_MALFORMED_DECLARATION_OR_ASSIGNMENT = "SYN007";
/** C, C++, Java: the left side of `=`, `+=`, ... or the operand of `++`/`--` is not a variable. */
export const SYN_INVALID_ASSIGNMENT_TARGET = "SYN008";

/**
 * Unsupported-feature error codes. Used when a program is valid in the real
 * language but uses something this compiler's subset does not support
 * (see docs/language-support.md). The message always says
 * "not supported in this compiler" and names the language.
 */
export const UNS_UNSUPPORTED_FEATURE = "UNS001";

/** Semantic (Phase 5) error codes. */
export const SEM_UNDECLARED = "SEM001";
export const SEM_REDECLARATION = "SEM002";
export const SEM_SCOPE_VIOLATION = "SEM003";
export const SEM_TYPE_MISMATCH = "SEM004";
export const SEM_INVALID_ASSIGNMENT = "SEM005";
export const SEM_NON_BOOL_CONDITION = "SEM006";
export const SEM_INVALID_LOGICAL_OPERAND = "SEM007";
/** C, C++, Java: `break` or `continue` outside a loop. */
export const SEM_JUMP_OUTSIDE_LOOP = "SEM008";

/** Semantic (Phase 5) warning codes. Warnings never stop compilation. */
export const SEMW_SHADOWING = "SEMW01";
export const SEMW_USED_BEFORE_ASSIGNMENT = "SEMW02";
export const SEMW_DIVISION_BY_ZERO = "SEMW03";
/** C, C++: a float/double value is stored in an int/char variable (the fraction is lost). */
export const SEMW_NARROWING = "SEMW04";
/** C, C++, Java: an expression statement whose value is computed and thrown away (`x + 1;`). */
export const SEMW_UNUSED_RESULT = "SEMW05";

/** Short title for each code, used in the docs table and the UI. */
export const ERROR_CODE_TITLES: Record<string, string> = {
  [LEX_INVALID_CHARACTER]: "Invalid character",
  [LEX_LONE_AMPERSAND_OR_PIPE]: "Lone '&' or '|'",
  [LEX_MALFORMED_NUMBER]: "Malformed number",
  [LEX_INVALID_IDENTIFIER]: "Identifier starts with a digit",
  [LEX_UNTERMINATED_COMMENT]: "Unterminated block comment",
  [LEX_MALFORMED_CHAR]: "Malformed character literal",
  [SYN_MISSING_SEMICOLON]: "Missing ';'",
  [SYN_MISSING_PAREN]: "Missing '(' or ')'",
  [SYN_MISSING_BRACE]: "Missing '}'",
  [SYN_EXPECTED_EXPRESSION]: "Expected an expression",
  [SYN_INVALID_STATEMENT_START]: "Token cannot start a statement",
  [SYN_CHAINED_RELATIONAL]: "Chained relational operators",
  [SYN_MALFORMED_DECLARATION_OR_ASSIGNMENT]: "Malformed declaration or assignment",
  [SYN_INVALID_ASSIGNMENT_TARGET]: "Invalid assignment target",
  [UNS_UNSUPPORTED_FEATURE]: "Feature not supported in this compiler",
  [SEM_UNDECLARED]: "Undeclared variable",
  [SEM_REDECLARATION]: "Redeclaration in the same scope",
  [SEM_SCOPE_VIOLATION]: "Variable used outside its scope",
  [SEM_TYPE_MISMATCH]: "Type mismatch in expression",
  [SEM_INVALID_ASSIGNMENT]: "Invalid assignment",
  [SEM_NON_BOOL_CONDITION]: "Non-boolean condition",
  [SEM_INVALID_LOGICAL_OPERAND]: "Invalid logical operand",
  [SEM_JUMP_OUTSIDE_LOOP]: "'break' or 'continue' outside a loop",
  [SEMW_SHADOWING]: "Variable shadows an outer variable",
  [SEMW_USED_BEFORE_ASSIGNMENT]: "Variable used before assignment",
  [SEMW_DIVISION_BY_ZERO]: "Division by literal zero",
  [SEMW_NARROWING]: "Implicit narrowing conversion",
  [SEMW_UNUSED_RESULT]: "Expression result unused",
};
