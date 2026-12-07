/**
 * Token definitions for Phase 1 (lexical analysis).
 *
 * A token is the smallest meaningful unit of the source text: a keyword,
 * identifier, literal, operator or delimiter. The lexer turns the raw
 * characters into a list of tokens, and the parser works only with tokens.
 */

/**
 * Every token type, as a list. `TokenType` below is the union of these strings,
 * so the list and the type can never get out of sync.
 */
export const TOKEN_TYPES = [
  // Keywords
  "KW_INT",
  "KW_FLOAT",
  "KW_BOOL",
  "KW_IF",
  "KW_ELSE",
  "KW_WHILE",
  "KW_PRINT",
  // Literals and names
  "BOOL_LITERAL",
  "INT_LITERAL",
  "FLOAT_LITERAL",
  "IDENTIFIER",
  // Arithmetic operators
  "PLUS",
  "MINUS",
  "STAR",
  "SLASH",
  "PERCENT",
  // Relational operators
  "LT",
  "GT",
  "LE",
  "GE",
  "EQ",
  "NE",
  // Logical operators
  "AND",
  "OR",
  "NOT",
  // Assignment
  "ASSIGN",
  // Delimiters
  "LBRACE",
  "RBRACE",
  "LPAREN",
  "RPAREN",
  "SEMICOLON",
  // Special
  "EOF",
  "ERROR",
] as const;

/** The type of a token, e.g. "KW_INT" or "IDENTIFIER". */
export type TokenType = (typeof TOKEN_TYPES)[number];

/** One token produced by the lexer. `line` and `column` are 1-based. */
export interface Token {
  type: TokenType;
  /** The exact source text of the token, e.g. "while", "x1", "3.14", "<=". */
  lexeme: string;
  line: number;
  column: number;
}

/**
 * Reserved words. The lexer first scans a whole identifier-shaped word, THEN
 * looks it up here (longest match): that is why "intx" is one IDENTIFIER and
 * not KW_INT followed by "x".
 *
 * A Map is used instead of a plain object so that words like "constructor"
 * or "toString" can never accidentally match built-in object properties.
 */
export const KEYWORDS: ReadonlyMap<string, TokenType> = new Map<string, TokenType>([
  ["int", "KW_INT"],
  ["float", "KW_FLOAT"],
  ["bool", "KW_BOOL"],
  ["if", "KW_IF"],
  ["else", "KW_ELSE"],
  ["while", "KW_WHILE"],
  ["print", "KW_PRINT"],
  ["true", "BOOL_LITERAL"],
  ["false", "BOOL_LITERAL"],
]);

/** Broad groups of tokens, used to color badges in the UI. */
export type TokenCategory =
  "keyword" | "identifier" | "literal" | "operator" | "delimiter" | "eof" | "error";

/** Returns the category of a token type (for UI coloring and summary counts). */
export function tokenCategory(type: TokenType): TokenCategory {
  switch (type) {
    case "KW_INT":
    case "KW_FLOAT":
    case "KW_BOOL":
    case "KW_IF":
    case "KW_ELSE":
    case "KW_WHILE":
    case "KW_PRINT":
      return "keyword";
    case "IDENTIFIER":
      return "identifier";
    case "BOOL_LITERAL":
    case "INT_LITERAL":
    case "FLOAT_LITERAL":
      return "literal";
    case "LBRACE":
    case "RBRACE":
    case "LPAREN":
    case "RPAREN":
    case "SEMICOLON":
      return "delimiter";
    case "EOF":
      return "eof";
    case "ERROR":
      return "error";
    default:
      return "operator";
  }
}

/**
 * Human-readable description of each token type. Used by the UI and by parser
 * error messages, e.g. "Expected ';' ..." instead of "Expected SEMICOLON".
 */
export const TOKEN_DESCRIPTIONS: Record<TokenType, string> = {
  KW_INT: "'int'",
  KW_FLOAT: "'float'",
  KW_BOOL: "'bool'",
  KW_IF: "'if'",
  KW_ELSE: "'else'",
  KW_WHILE: "'while'",
  KW_PRINT: "'print'",
  BOOL_LITERAL: "boolean literal",
  INT_LITERAL: "integer literal",
  FLOAT_LITERAL: "float literal",
  IDENTIFIER: "identifier",
  PLUS: "'+'",
  MINUS: "'-'",
  STAR: "'*'",
  SLASH: "'/'",
  PERCENT: "'%'",
  LT: "'<'",
  GT: "'>'",
  LE: "'<='",
  GE: "'>='",
  EQ: "'=='",
  NE: "'!='",
  AND: "'&&'",
  OR: "'||'",
  NOT: "'!'",
  ASSIGN: "'='",
  LBRACE: "'{'",
  RBRACE: "'}'",
  LPAREN: "'('",
  RPAREN: "')'",
  SEMICOLON: "';'",
  EOF: "end of input",
  ERROR: "invalid token",
};
