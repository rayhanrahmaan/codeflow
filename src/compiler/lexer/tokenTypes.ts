/**
 * Token definitions for Phase 1 (lexical analysis).
 *
 * A token is the smallest meaningful unit of the source text: a keyword,
 * identifier, literal, operator or delimiter. The lexer turns the raw
 * characters into a list of tokens, and the parser works only with tokens.
 */
import type { Language } from "../language";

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
  // Keywords of the C, C++ and Java modes only (see KEYWORDS_BY_LANGUAGE)
  "KW_CHAR",
  "KW_DOUBLE",
  "KW_FOR",
  "KW_DO",
  "KW_BREAK",
  "KW_CONTINUE",
  "KW_VOID",
  "KW_RETURN",
  // Literals and names
  "BOOL_LITERAL",
  "INT_LITERAL",
  "FLOAT_LITERAL",
  "IDENTIFIER",
  "CHAR_LITERAL",
  // C, C++, Java only: "text" (allowed only as printed text)
  "STRING_LITERAL",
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
  // C, C++ and Java only: increment/decrement and compound assignment
  "INCREMENT",
  "DECREMENT",
  "PLUS_ASSIGN",
  "MINUS_ASSIGN",
  "STAR_ASSIGN",
  "SLASH_ASSIGN",
  "PERCENT_ASSIGN",
  // C and C++ only: a single '&' (only `&x` in scanf is supported)
  "AMPERSAND",
  // C++ only: stream operators and the scope operator of `std::cout`
  "LSHIFT",
  "RSHIFT",
  "SCOPE",
  "DOT",
  // Delimiters
  "LBRACE",
  "RBRACE",
  "LPAREN",
  "RPAREN",
  "SEMICOLON",
  "COMMA",
  "LBRACKET",
  "RBRACKET",
  // C and C++ only: a whole preprocessor line such as `#include <stdio.h>`
  "DIRECTIVE",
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

/** Reserved words shared by the C, C++ and Java modes. */
const C_FAMILY_KEYWORDS: readonly (readonly [string, TokenType])[] = [
  ["int", "KW_INT"],
  ["float", "KW_FLOAT"],
  ["double", "KW_DOUBLE"],
  ["char", "KW_CHAR"],
  ["if", "KW_IF"],
  ["else", "KW_ELSE"],
  ["while", "KW_WHILE"],
  ["do", "KW_DO"],
  ["for", "KW_FOR"],
  ["break", "KW_BREAK"],
  ["continue", "KW_CONTINUE"],
  ["void", "KW_VOID"],
  ["return", "KW_RETURN"],
  ["true", "BOOL_LITERAL"],
  ["false", "BOOL_LITERAL"],
];

/**
 * The reserved words of each language mode. Mini keeps exactly its original
 * table, so in mini `for` or `char` are still ordinary identifiers.
 * C and C++ spell the boolean type `bool`, Java spells it `boolean`
 * (both give the token KW_BOOL). `print` is a keyword in mini only.
 */
export const KEYWORDS_BY_LANGUAGE: Record<Language, ReadonlyMap<string, TokenType>> = {
  mini: KEYWORDS,
  c: new Map<string, TokenType>([...C_FAMILY_KEYWORDS, ["bool", "KW_BOOL"]]),
  cpp: new Map<string, TokenType>([...C_FAMILY_KEYWORDS, ["bool", "KW_BOOL"]]),
  java: new Map<string, TokenType>([...C_FAMILY_KEYWORDS, ["boolean", "KW_BOOL"]]),
};

/**
 * Contextual keywords: words that the PARSER recognises by spelling but the
 * lexer leaves as IDENTIFIER tokens (so `class` stays a legal variable name
 * in C, and the token table matches the language's own lexer). Used only
 * for display, e.g. editor highlighting. `import` is written as a template
 * literal: see IMPORT_WORD in parser/javaParser.ts.
 */
export const CONTEXTUAL_KEYWORDS: Record<Language, ReadonlySet<string>> = {
  mini: new Set<string>(),
  c: new Set<string>(),
  cpp: new Set<string>(["using", "namespace"]),
  java: new Set<string>([
    `import`,
    "public",
    "private",
    "protected",
    "static",
    "final",
    "class",
    "extends",
    "new",
  ]),
};

/**
 * True if `token` is an IDENTIFIER that the parser treats as a keyword in
 * `language` (see CONTEXTUAL_KEYWORDS).
 */
export function isContextualKeyword(token: Token, language: Language): boolean {
  return token.type === "IDENTIFIER" && CONTEXTUAL_KEYWORDS[language].has(token.lexeme);
}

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
    case "KW_CHAR":
    case "KW_DOUBLE":
    case "KW_FOR":
    case "KW_DO":
    case "KW_BREAK":
    case "KW_CONTINUE":
    case "KW_VOID":
    case "KW_RETURN":
    case "DIRECTIVE":
      return "keyword";
    case "IDENTIFIER":
      return "identifier";
    case "BOOL_LITERAL":
    case "INT_LITERAL":
    case "FLOAT_LITERAL":
    case "CHAR_LITERAL":
    case "STRING_LITERAL":
      return "literal";
    case "LBRACE":
    case "RBRACE":
    case "LPAREN":
    case "RPAREN":
    case "SEMICOLON":
    case "COMMA":
    case "LBRACKET":
    case "RBRACKET":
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
  KW_CHAR: "'char'",
  KW_DOUBLE: "'double'",
  KW_FOR: "'for'",
  KW_DO: "'do'",
  KW_BREAK: "'break'",
  KW_CONTINUE: "'continue'",
  KW_VOID: "'void'",
  KW_RETURN: "'return'",
  BOOL_LITERAL: "boolean literal",
  INT_LITERAL: "integer literal",
  FLOAT_LITERAL: "float literal",
  IDENTIFIER: "identifier",
  CHAR_LITERAL: "character literal",
  STRING_LITERAL: "string literal",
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
  INCREMENT: "'++'",
  DECREMENT: "'--'",
  PLUS_ASSIGN: "'+='",
  MINUS_ASSIGN: "'-='",
  STAR_ASSIGN: "'*='",
  SLASH_ASSIGN: "'/='",
  PERCENT_ASSIGN: "'%='",
  AMPERSAND: "'&'",
  LSHIFT: "'<<'",
  RSHIFT: "'>>'",
  SCOPE: "'::'",
  DOT: "'.'",
  LBRACE: "'{'",
  RBRACE: "'}'",
  LPAREN: "'('",
  RPAREN: "')'",
  SEMICOLON: "';'",
  COMMA: "','",
  LBRACKET: "'['",
  RBRACKET: "']'",
  DIRECTIVE: "preprocessor line",
  EOF: "end of input",
  ERROR: "invalid token",
};
