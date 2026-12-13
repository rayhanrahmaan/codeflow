# Phase 2: Grammar and Syntax Analysis

Code: [`src/compiler/parser/`](../src/compiler/parser/)
Tests: [`tests/unit/parser.test.ts`](../tests/unit/parser.test.ts)

> **Scope.** This grammar is the **mini** mode, fixed by the lab manual. The C, C++ and Java
> modes extend it (functions, arrays, `for`, `do`, I/O statements, `class Main`); see
> [language-support.md](language-support.md).

The parser is a **hand-written recursive-descent parser**. Each grammar rule below has one
TypeScript function with the same name (`statement` → `parseStatement`, `logicalOr` →
`parseLogicalOr`, …). No parser generator (Bison/Yacc/ANTLR) is used.

## 1. Context-free grammar (EBNF)

Notation: `X*` = zero or more, `X?` = optional, `( … )` = grouping, `"…"` = a literal token,
UPPERCASE = a token class produced by the lexer.

```
program        → statement* EOF
statement      → declaration
               | assignment
               | ifStatement
               | whileStatement
               | printStatement
               | block
declaration    → type IDENTIFIER ( "=" expression )? ";"
type           → "int" | "float" | "bool"
assignment     → IDENTIFIER "=" expression ";"
ifStatement    → "if" "(" expression ")" statement ( "else" statement )?
whileStatement → "while" "(" expression ")" statement
printStatement → "print" expression ";"
block          → "{" statement* "}"

expression     → logicalOr
logicalOr      → logicalAnd ( "||" logicalAnd )*
logicalAnd     → equality ( "&&" equality )*
equality       → relational ( ( "==" | "!=" ) relational )*
relational     → additive ( ( "<" | ">" | "<=" | ">=" ) additive )?
additive       → multiplicative ( ( "+" | "-" ) multiplicative )*
multiplicative → unary ( ( "*" | "/" | "%" ) unary )*
unary          → ( "!" | "-" ) unary | primary
primary        → INT_LITERAL | FLOAT_LITERAL | "true" | "false"
               | IDENTIFIER | "(" expression ")"
```

## 2. Rule → function map

| Grammar rule | Function | File |
|---|---|---|
| `program` | `parseProgram` | `statementParser.ts` |
| `statement*` (program / block bodies) | `parseStatementList` | `statementParser.ts` |
| `statement` | `parseStatement` | `statementParser.ts` |
| `declaration`, `type` | `parseDeclaration`, `parseType` | `statementParser.ts` |
| `assignment` | `parseAssignment` | `statementParser.ts` |
| `ifStatement` | `parseIfStatement` | `statementParser.ts` |
| `whileStatement` | `parseWhileStatement` | `statementParser.ts` |
| `printStatement` | `parsePrintStatement` | `statementParser.ts` |
| `block` | `parseBlock` | `statementParser.ts` |
| `expression` … `primary` | `parseExpression` … `parsePrimary` | `expressionParser.ts` |

## 3. Operator precedence and associativity

From **lowest** to **highest** precedence. A rule lower in the grammar binds tighter.

| Level | Operators | Rule | Associativity |
|---|---|---|---|
| 1 (lowest) | `\|\|` | `logicalOr` | left |
| 2 | `&&` | `logicalAnd` | left |
| 3 | `==` `!=` | `equality` | left |
| 4 | `<` `>` `<=` `>=` | `relational` | **non-associative** |
| 5 | `+` `-` | `additive` | left |
| 6 | `*` `/` `%` | `multiplicative` | left |
| 7 (highest) | unary `!` `-` | `unary` | right (prefix, can repeat: `!!a`, `- -x`) |

Examples:

| Source | Parsed as |
|---|---|
| `a + b * 2` | `a + (b * 2)` |
| `a - b - c` | `(a - b) - c` (left-associative) |
| `!a && b \|\| c` | `((!a) && b) \|\| c` |
| `a < b == c < d` | `(a < b) == (c < d)` |
| `-x * y` | `(-x) * y` |
| `a < b < c` | **syntax error** `SYN006` |

### Why relational operators are non-associative

`a < b < c` would mean `(a < b) < c`, which compares a `bool` with a number. That is almost
always a mistake (in mathematics it means "a < b and b < c"). The `relational` rule therefore
allows **at most one** relational operator (`?` instead of `*`). If a second one follows, the
parser reports:

```
Syntax Error SYN006: Relational operators cannot be chained: use '&&' to combine comparisons, e.g. 'a < b && b < c'
```

Equality operators stay left-associative, so `a == b == c` parses (the semantic analyzer then
checks the types).

## 4. Removing left recursion

A textbook grammar writes additive expressions **left-recursively**:

```
additive → additive "+" multiplicative | multiplicative
```

A recursive-descent function for this rule would call itself first, before consuming any token,
and recurse forever. We rewrite it as **iteration**:

```
additive → multiplicative ( ( "+" | "-" ) multiplicative )*
```

and implement the `( … )*` with a `while` loop that builds the tree **to the left**:

```ts
let left = parseMultiplicative(state);
while (state.match("PLUS", "MINUS")) {
  const operator = state.previous();
  const right = parseMultiplicative(state);
  left = makeBinary(operator, left, right); // (left op right) becomes the new left
}
return left;
```

Because each new node takes the previous result as its *left* child, `a - b - c` becomes
`(a - b) - c`. So the loop keeps the left associativity of the original left-recursive rule.

## 5. FIRST sets (why the grammar is LL(1))

The parser picks a `statement` alternative by looking at **one** token. That works because the
FIRST sets of the alternatives do not overlap:

| Rule | FIRST set |
|---|---|
| `declaration` | `int` `float` `bool` |
| `assignment` | IDENTIFIER |
| `ifStatement` | `if` |
| `whileStatement` | `while` |
| `printStatement` | `print` |
| `block` | `{` |
| **`statement`** | `int` `float` `bool` IDENTIFIER `if` `while` `print` `{` |
| `type` | `int` `float` `bool` |
| `primary` | INT_LITERAL FLOAT_LITERAL `true` `false` IDENTIFIER `(` |
| `unary` | `!` `-` + FIRST(`primary`) |
| `expression` (and every level down to `multiplicative`) | = FIRST(`unary`) |

A token outside FIRST(`statement`) at the start of a statement (for example `else`, `)`, `5`
or `;`) is reported as `SYN005`.

## 6. The dangling `else`

```
if (a) if (b) print x; else print y;
```

The grammar is ambiguous here: the `else` could belong to either `if`. We use the standard
rule: **`else` binds to the nearest unmatched `if`**. So the code above means:

```
if (a) {
  if (b) print x; else print y;
}
```

This needs no extra grammar rules. `parseIfStatement` parses the then-branch and then checks
*greedily* for `else`. The innermost `if` is still being parsed when the parser reaches the
`else`, so the inner `if` takes it:

```ts
const thenBranch = parseStatement(state);
let elseBranch = null;
if (state.match("KW_ELSE")) {   // greedy: the innermost open `if` takes the `else`
  elseBranch = parseStatement(state);
}
```

To attach the `else` to the outer `if`, the programmer uses braces:
`if (a) { if (b) print x; } else print y;`

## 7. Syntax error handling (panic-mode recovery)

The parser never stops at the first error and never throws to its caller. It always returns
`{ ast, errors, trace }`.

1. **Report.** When a token does not fit, the parser reports a diagnostic that names what was
   expected and what was found (using lexemes, not internal names):
   ```
   [Line 3:6] Syntax Error SYN001: Expected ';' after assignment to 'x' but found 'y'
   ```
   *Expected-token* errors (missing `;`, `)`, `=` …) are reported **just after the previous
   token**, where the missing symbol belongs. That is usually the end of the line with the
   mistake, not the start of the next line. *Unexpected-token* errors (`SYN004`, `SYN005`) are
   reported at the unexpected token.
2. **Abandon the statement.** Internally the parser throws a private `ParseError`, which is
   caught by the nearest statement-list loop (`parseStatementList`). The broken statement is
   left out of the AST.
3. **Synchronize.** The parser skips tokens until a **synchronizing token**:
   - `;`, which is consumed (the end of the broken statement), or
   - `}`, not consumed, so the enclosing block can still close normally, or
   - a keyword that starts a statement (`int` `float` `bool` `if` `while` `print`) or `{`,
     not consumed, because the next statement starts there, or
   - EOF.
4. **Resume.** Parsing continues with the next statement.

Why these tokens? They are the places where a new statement is sure to begin (after `;`, or at a
statement keyword) or where a block ends (`}`). Restarting there is almost always safe.

**No cascades.** After an error the parser is in *panic mode*. New errors are suppressed until
one token has been matched successfully. This prevents one mistake from producing a chain of
follow-up errors.

**Always progress.** If synchronization stops at the very token where the failed statement
began (for example a stray `}` at the top level), the parser skips that token. This prevents an
infinite loop.

**Missing `;`.** If a declaration, assignment or `print` is complete except for its final `;`,
the parser reports `SYN001` but does **not** abandon the statement. It is kept in the AST and
parsing continues at the current token. This avoids follow-up semantic errors: dropping
`int x = 5` would make every later use of `x` an "undeclared variable". If the current token
cannot start a statement (as in `x = 5 6;`), normal recovery skips it silently, because the
parser is still in panic mode.

**Missing `}`.** If the input ends inside a block, the parser reports `SYN003` (naming the line
where the block was opened) but keeps the block and its statements in the AST.

**Lexical `ERROR` tokens** are removed before parsing. The lexer has already reported them, so
the parser does not report them again.

### Syntax error codes

| Code | Meaning | Example |
|---|---|---|
| `SYN001` | Missing `;` | `x = 5` followed by `y = 6;` |
| `SYN002` | Missing `(` or `)` | `if (x > 0 {` |
| `SYN003` | Missing `}` | block not closed before end of file |
| `SYN004` | Expected an expression | `x = ;`, `x = 5 + ;` |
| `SYN005` | Token cannot start a statement | `else` without `if`, stray `)`, `5;` |
| `SYN006` | Chained relational operators | `a < b < c` |
| `SYN007` | Malformed declaration or assignment (missing identifier or `=`) | `int = 5;`, `x 5;` |

## 8. Parse trace

The parser records a trace so the UI can show the descent:

| Action | Recorded when |
|---|---|
| `enter` | a rule function starts (`rule` = grammar rule name) |
| `exit` | a rule function returns (also when it fails) |
| `match` | a token is consumed (`token` = its lexeme) |
| `error` | a syntax error is reported |
| `recover` | panic-mode recovery skipped tokens and resumed |

Each entry also stores its `depth` (nesting level of rule calls) and the source `line`. The trace
is capped at **5000 entries** (`traceTruncated` is set when the cap is hit), so very large
programs stay fast.
