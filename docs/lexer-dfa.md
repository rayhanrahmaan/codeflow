# Phase 1: Lexical Analyzer (hand-written DFA)

Code: [`src/compiler/lexer/lexer.ts`](../src/compiler/lexer/lexer.ts),
[`src/compiler/lexer/tokenTypes.ts`](../src/compiler/lexer/tokenTypes.ts)
Tests: [`tests/unit/lexer.test.ts`](../tests/unit/lexer.test.ts)

> **Scope.** This document describes the **mini** mode. The C, C++ and Java modes use the same
> DFA with more keywords and tokens (`char` and string literals, `++`, `+=`, `[ ]`, `#include`,
> `<<`, `::`, `.`); see [language-support.md](language-support.md).

The lexer reads the source **one character at a time** and groups the characters into tokens.
It does not use regular expressions or a lexer generator (Flex/Lex). Each state of the
deterministic finite automaton (DFA) below is a branch or a helper method in `lexer.ts`.

Entry point: `tokenize(source): { tokens, errors }`. The token list always ends with `EOF`.

## 1. Token table

| Token type | Lexeme(s) | Category |
|---|---|---|
| `KW_INT` `KW_FLOAT` `KW_BOOL` | `int` `float` `bool` | keyword |
| `KW_IF` `KW_ELSE` `KW_WHILE` `KW_PRINT` | `if` `else` `while` `print` | keyword |
| `BOOL_LITERAL` | `true` `false` | literal |
| `INT_LITERAL` | `[0-9]+` e.g. `42` | literal |
| `FLOAT_LITERAL` | `[0-9]+ '.' [0-9]+` e.g. `3.14` | literal |
| `IDENTIFIER` | `[A-Za-z_][A-Za-z0-9_]*`, not a keyword | identifier |
| `PLUS` `MINUS` `STAR` `SLASH` `PERCENT` | `+` `-` `*` `/` `%` | operator |
| `LT` `GT` `LE` `GE` `EQ` `NE` | `<` `>` `<=` `>=` `==` `!=` | operator |
| `AND` `OR` `NOT` | `&&` `\|\|` `!` | operator |
| `ASSIGN` | `=` | operator |
| `LBRACE` `RBRACE` `LPAREN` `RPAREN` `SEMICOLON` | `{` `}` `(` `)` `;` | delimiter |
| `EOF` | (end of input) | eof |
| `ERROR` | text of a lexical error | error |

Discarded (no token): whitespace (space, tab, `\r`, `\n`), `// line comments`, `/* block comments */`.

## 2. DFA states

| State | Meaning | Implemented in |
|---|---|---|
| **S0 START** | Start of a new token; dispatch on the first character | `scanToken` |
| **S1 WS** | Whitespace: skip it. `\n` increments the line and resets the column | `scanToken` + `advance` |
| **S2 IDENT** | Inside an identifier or keyword: `[A-Za-z0-9_]*` | `scanIdentifierOrKeyword` |
| **S3 INT** | Inside the digits of a number | `scanNumber` / `consumeDigits` |
| **S4 DOT** | Saw `digits '.'`; at least one more digit is needed | `scanNumber` |
| **S5 FLOAT** | Inside the digits after the `.` | `scanNumber` |
| **S6 SLASH** | Saw `/`: division, `//` or `/*` | `scanSlash` |
| **S7 LINE_COMMENT** | Skip to the end of the line | `skipLineComment` |
| **S8 BLOCK_COMMENT** | Skip until `*/` | `skipBlockComment` |
| **S9 BLOCK_STAR** | Inside a block comment, just saw `*` | `skipBlockComment` (`peek`/`peekNext`) |
| **S10 LT / GT / ASSIGN / BANG** | Saw `<` `>` `=` `!`; check for a following `=` | `scanToken` + `match("=")` |
| **S11 AMP / PIPE** | Saw `&` or `\|`; the same character must follow | `scanToken` + `match` |
| **ERR** | Error state: report, emit an `ERROR` token, return to S0 | `addError` |

Accepting states emit a token and return to **S0**.

```mermaid
stateDiagram-v2
    direction LR
    [*] --> S0
    S0 --> S0: space, tab, CR, LF (skip)

    S0 --> S2_IDENT: letter or _
    S2_IDENT --> S2_IDENT: letter, digit, _
    S2_IDENT --> S0: other / emit KEYWORD or IDENTIFIER

    S0 --> S3_INT: digit
    S3_INT --> S3_INT: digit
    S3_INT --> S4_DOT: .
    S3_INT --> S0: other / emit INT_LITERAL
    S3_INT --> ERR: letter or _ (LEX004, e.g. 9abc)
    S4_DOT --> S5_FLOAT: digit
    S4_DOT --> ERR: not a digit (LEX003, e.g. 12.)
    S5_FLOAT --> S5_FLOAT: digit
    S5_FLOAT --> S0: other / emit FLOAT_LITERAL
    S5_FLOAT --> ERR: . or letter (LEX003, e.g. 1.2.3)

    S0 --> S6_SLASH: /
    S6_SLASH --> S7_LINE_COMMENT: /
    S6_SLASH --> S8_BLOCK_COMMENT: *
    S6_SLASH --> S0: other / emit SLASH
    S7_LINE_COMMENT --> S7_LINE_COMMENT: not LF
    S7_LINE_COMMENT --> S0: LF or EOF
    S8_BLOCK_COMMENT --> S8_BLOCK_COMMENT: not *
    S8_BLOCK_COMMENT --> S9_BLOCK_STAR: *
    S9_BLOCK_STAR --> S0: / (comment closed)
    S9_BLOCK_STAR --> S9_BLOCK_STAR: *
    S9_BLOCK_STAR --> S8_BLOCK_COMMENT: other
    S8_BLOCK_COMMENT --> ERR: EOF (LEX005)

    S0 --> S10_REL: < > = !
    S10_REL --> S0: = / emit LE GE EQ NE
    S10_REL --> S0: other / emit LT GT ASSIGN NOT

    S0 --> S11_AMP_PIPE: & or |
    S11_AMP_PIPE --> S0: same char / emit AND or OR
    S11_AMP_PIPE --> ERR: other (LEX002)

    S0 --> S0: + - * % { } ( ) ; / emit single-char token
    S0 --> ERR: any other char (LEX001)
    ERR --> S0: emit ERROR token, keep scanning
```

> In the code, `S9_BLOCK_STAR` does not need its own variable: `skipBlockComment` checks
> `peek() === "*" && peekNext() === "/"`, which is the same transition with two-character
> lookahead.

## 3. Key design decisions

1. **Longest match (maximal munch).** The lexer always takes the longest token that fits.
   - `<=` is one `LE` token, not `LT` + `ASSIGN`. `<==` is `LE` + `ASSIGN`.
   - An identifier-shaped word is scanned **completely first**, then looked up in the
     `KEYWORDS` table. That is why `intx` and `iffy` are identifiers, not a keyword plus a name.
2. **Keyword table is a `Map`**, not a plain object, so `constructor` or `toString` can never
   match a built-in JavaScript object property.
3. **`true` and `false`** are reserved words, but they produce a `BOOL_LITERAL` token (not a
   keyword token), because the parser treats them as values.
4. **Unary minus is not part of a number.** `-5` is `MINUS` `INT_LITERAL`. The parser builds the
   negative value (grammar rule `unary`).
5. **Floats need digits on both sides of the dot.** `.5` is an invalid `.` followed by `5`, and
   `12.` is a malformed number.
6. **Block comments do not nest.** The first `*/` closes the comment, as in C.
7. **Positions are 1-based.** A column counts UTF-16 code units, so a tab is one column and an
   emoji is two. This matches how the editor (CodeMirror) counts columns.
8. **Windows line endings.** `\r` is ordinary whitespace and only `\n` starts a new line, so
   `\r\n` files get correct line numbers.

## 4. Lexical errors and recovery

For every lexical error the lexer:

1. adds a `Diagnostic` (phase `lexical`, with line and column), and
2. adds **one** `ERROR` token to the token stream (shown in red in the UI), then
3. continues scanning from the next character, so one run reports every error.

The parser (Phase 2) ignores `ERROR` tokens, so one bad character does not also cause a
syntax error.

| Code | Error | Example | Error token lexeme | Reported at |
|---|---|---|---|---|
| `LEX001` | Invalid character | `@` `#` `$` `"` `'` `` ` `` `.` `é` | the character | the character |
| `LEX002` | Lone `&` or `\|` | `a & b` | `&` | the `&` |
| `LEX003` | Malformed number | `12.` `1.2.3` `3.14f` | the whole malformed run | first digit |
| `LEX004` | Identifier starts with a digit | `9abc` | `9abc` (one token, not `9` + `abc`) | first digit |
| `LEX005` | Unterminated block comment | `/* ...` to end of file | `/*` | where `/*` started |

Message examples (formatted with `formatDiagnostic`):

```
[Line 1:11] Lexical Error LEX001: Invalid character '@'
[Line 3:12] Lexical Error LEX002: Unexpected '&': did you mean '&&'?
[Line 1:5] Lexical Error LEX003: Malformed number '12.': '.' must be followed by at least one digit
[Line 2:11] Lexical Error LEX003: Malformed number '1.2.3'
[Line 4:5] Lexical Error LEX004: Invalid identifier '9abc': identifiers must start with a letter or '_', not a digit
[Line 2:3] Lexical Error LEX005: Unterminated block comment: '/*' is never closed with '*/'
```

Invisible or non-ASCII characters are also shown by code point, e.g.
`Invalid character (U+0000)` or `Invalid character 'é' (U+00E9)`.

## 5. Worked example

Source: `int x = 5 + 2 * 3;`

| # | Type | Lexeme | Line | Column |
|---|---|---|---|---|
| 1 | `KW_INT` | `int` | 1 | 1 |
| 2 | `IDENTIFIER` | `x` | 1 | 5 |
| 3 | `ASSIGN` | `=` | 1 | 7 |
| 4 | `INT_LITERAL` | `5` | 1 | 9 |
| 5 | `PLUS` | `+` | 1 | 11 |
| 6 | `INT_LITERAL` | `2` | 1 | 13 |
| 7 | `STAR` | `*` | 1 | 15 |
| 8 | `INT_LITERAL` | `3` | 1 | 17 |
| 9 | `SEMICOLON` | `;` | 1 | 18 |
| 10 | `EOF` | | 1 | 19 |
