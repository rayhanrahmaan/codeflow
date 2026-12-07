# Viva Guide

A preparation sheet for the live demo and the individual viva. Every team member should be able
to run the demo and answer the questions for **every** phase, not only the part they wrote.
Each answer points to the file or document that backs it up.

## 1. Five-minute demo script

1. **Open the app** (live site or `npm run dev`, then <http://localhost:5179>).
   The "Manual sample (Section 5.5)" program is loaded and all six phase cards are green.
2. **Walkthrough.** Click **Walkthrough** in the pipeline bar. It opens each phase tab for
   about 0.7 s. Pause on any phase to talk about it.
3. **Tokens.** Point at the category chips and click a row: the editor jumps to the token.
   Explain that the editor colors also come from *our* lexer.
4. **Parser.** Show the colored parse trace: `→ whileStatement`, `✓ match 'while'`. Open the
   **Grammar** drawer and show that `whileStatement` has its own function.
5. **AST.** Collapse and expand nodes, switch to **Text**, then **Download .dot**.
6. **Symbol table.** Load "Nested scopes": three scopes, shadowing warning `SEMW01`.
7. **TAC.** Load "Manual TAC example (Section 4.6)": `t1 = b * 2`, `t2 = a + t1`, `c = t2`.
   Hover an instruction to highlight its source line.
8. **Errors.** Load the error samples one by one:
   - "Invalid characters": `LEX001`, scanning continues.
   - "Missing semicolons": `SYN001`, recovery note, the rest of the program still parses.
   - "Undeclared variables" or "Scope violation": `SEM001` / `SEM003`; TAC card turns gray
     ("skipped").
9. **Live edit.** Type `int y = true + 1;`. Auto-compile shows `SEM004` within 300 ms; the line
   turns red. Fix it and the TAC card turns green again.
10. **CLI** (optional): `npm run compile -- examples/errors_demo.mini` prints one error of each
    kind and exits with code 1.

## 2. General questions

**Q: Did you use Flex, Bison, ANTLR or any parsing library?**
No. The lexer and parser are hand-written TypeScript. `tests/unit/purity.test.ts` fails if
`src/compiler/` imports any package. The editor (CodeMirror) is used only as a text box; its
colors come from our `tokenize()`.

**Q: What are the phases and what does each produce?**
Lexer → tokens. Parser → AST (+ parse trace). Semantic analyzer → symbol table, types,
diagnostics. TAC generator → three-address code. See [architecture.md](architecture.md).

**Q: Why does the compiler keep going after an error?**
So the user sees every problem in one run. Lexer, parser and semantic analyzer always run. Only
TAC is skipped when there is at least one error, because code for an invalid program has no
meaning.

**Q: What is the difference between an error and a warning?**
Errors (`LEX`, `SYN`, `SEM00x`) make the program invalid and block TAC. Warnings (`SEMW01`–
`SEMW03`: shadowing, use before assignment, division by literal zero) are advice; TAC is still
generated.

## 3. Phase 1: Lexer ([lexer-dfa.md](lexer-dfa.md))

**Q: What is a token, a lexeme and a pattern?**
The lexeme is the actual text (`count`). The token is its class (`IDENTIFIER`) plus position.
The pattern is the rule that describes the class (letter or `_`, then letters, digits, `_`).

**Q: How is your lexer a DFA?**
Each state is a point in the scanning code: S0 dispatches on the first character, S2 is inside
an identifier, S3/S4/S5 are integer, dot and fraction, S6–S9 handle `/`, `//` and `/* */`, etc.
Transitions are `peek()` / `advance()` / `match()` calls. Accepting states emit a token.
No regular expressions are used.

**Q: What is maximal munch?**
Always take the longest token that fits. `<=` is one token, not `<` then `=`. `intx` is one
identifier, not `int` + `x`.

**Q: How do you tell keywords from identifiers?**
The whole word is scanned first, then looked up in the `KEYWORDS` `Map`. Found → keyword
token, otherwise `IDENTIFIER`. This is simpler than separate DFA states per keyword.

**Q: What happens on an invalid character?**
Report `LEX001` with line and column, emit one `ERROR` token, continue with the next
character. The parser ignores `ERROR` tokens, so there is no duplicate syntax error.

**Q: Is `-5` one token?** No: `MINUS` + `INT_LITERAL`. The parser's `unary` rule builds it.

## 4. Phase 2: Parser ([grammar.md](grammar.md))

**Q: What kind of parser is it?**
Top-down recursive descent, one function per grammar rule. The grammar is LL(1): one token of
lookahead always decides which rule to use (FIRST sets in grammar.md section 5).

**Q: How did you handle operator precedence?**
One grammar level per precedence level: `logicalOr` → `logicalAnd` → `equality` →
`relational` → `additive` → `multiplicative` → `unary` → `primary`. A deeper rule binds
tighter, so `a + b * c` groups as `a + (b * c)`.

**Q: Recursive descent cannot handle left recursion. What did you do?**
`additive → additive "+" multiplicative` was rewritten as
`additive → multiplicative ( "+" multiplicative )*`, implemented with a loop. The loop builds
the tree left-to-right, so operators stay left-associative.

**Q: What about the dangling else?**
`else` binds to the nearest unmatched `if`. `parseIfStatement` checks for `else` greedily
right after the then-branch, so the innermost `if` takes it.

**Q: Explain panic-mode recovery.**
On an error: report it, abandon the statement, skip tokens until a synchronizing token
(`;` consumed; `}`, a statement keyword, `{` or EOF not consumed), then continue. While in panic
mode, new errors are suppressed until a token matches, which prevents cascades. If skipping made
no progress, one token is skipped to avoid an infinite loop.

**Q: Why is a missing `;` treated specially?**
The statement is complete apart from the `;`, so it is kept in the AST. Dropping
`int x = 5` would make every later use of `x` a false "undeclared variable" error.

**Q: Why is `a < b < c` an error?** Relational operators are non-associative (`?` not `*`
in the grammar), because `(a < b) < c` would compare a `bool` with a number. Code `SYN006`.

## 5. Phase 3: AST

**Q: Parse tree vs. AST?**
A parse tree has a node for every grammar rule and token, including `(`, `)` and `;`. The AST
keeps only what matters for meaning: `BinaryOp(+, a, BinaryOp(*, b, c))`. Parentheses are gone;
their effect is in the tree shape.

**Q: How is the AST represented?**
A TypeScript discriminated union on `kind` (`Program`, `VarDecl`, `If`, `BinaryOp`, …). Every
walker (printer, DOT exporter, semantic analyzer, TAC generator) uses a `switch` on `kind`, and
the compiler checks that every case is handled.

**Q: What is the DOT export?** Graphviz text (`ast.dot`). `dot -Tpng ast.dot -o ast.png` draws it.

## 6. Phase 4: Symbol table ([type-rules.md](type-rules.md) section 4)

**Q: How does your symbol table handle scopes?**
A stack of scopes. `{` pushes a new scope, `}` pops it. Lookup searches from the innermost
scope outwards. Every scope is also kept in a history list, so the UI can show closed scopes.

**Q: What does each entry store?**
Name, type, scope id, nesting level, parent scope, line and column of the declaration.

**Q: SEM001 vs. SEM003?**
If the name is not in any open scope, the table checks the closed scopes. Found there →
`SEM003` "not visible here; declared inside block scope #2, which has ended". Not found at all →
`SEM001` "used but never declared".

**Q: Is shadowing allowed?** Yes, with warning `SEMW01`. In TAC the inner variable is renamed
`x_<scopeId>` so the two variables do not collide.

## 7. Phase 5: Semantic analysis ([type-rules.md](type-rules.md))

**Q: Which checks do you perform?**
Undeclared variables (SEM001), redeclaration (SEM002), scope violation (SEM003), type mismatch
in expressions (SEM004), invalid assignment (SEM005), non-bool condition (SEM006), invalid
logical operand (SEM007). The Semantic tab shows them as a checklist.

**Q: Which conversions are implicit?**
Only `int` → `float` (widening, no information lost). `float` → `int` is SEM005 because it
would drop the fraction. Numbers never convert to `bool`, so `while (x)` is SEM006.

**Q: How do you avoid one mistake producing many errors?**
An expression with an error gets the internal type `"error"`, and every rule stays silent on
`"error"`. `int y = (z + 1) * 2;` with undeclared `z` gives only SEM001, not four errors.
Comparisons and logical operators still yield `bool`, so checking continues normally.

## 8. Phase 6: TAC ([tac-spec.md](tac-spec.md))

**Q: What is three-address code?**
An intermediate representation where each instruction has at most one operator and at most
three addresses: `t1 = b * 2`. Complex expressions become a sequence of such steps.

**Q: How do you generate code for an expression?**
Post-order traversal: generate both operands first, then one instruction into a new temporary.
`c = a + b * 2` → `t1 = b * 2`, `t2 = a + t1`, `c = t2`.

**Q: Show the scheme for `while`.**
```
Lstart:
    code(c)
    ifFalse tc goto Lend
    code(S)
    goto Lstart
Lend:
```
Two labels: one to jump back to, one to jump out to. `if` without `else` needs only one.

**Q: Why is TAC not generated when there are errors?**
The program has no defined meaning; for example an undeclared variable has no storage and a
type error has no correct instruction.

## 9. Engineering questions

**Q: How do you know it works?** 300 automated tests, including golden tests: 19 programs
whose full output is stored in `.expected.txt` files. Coverage of the compiler is about 99%;
CI fails below 90%.

**Q: Why TypeScript and a browser app?** One language for compiler and UI, instant feedback
while typing, and free hosting on GitHub Pages. Strict mode and discriminated unions catch
missing cases at compile time.

**Q: What would you add next?** Code generation to a stack machine or assembly, constant
folding and dead-code elimination on the TAC, and an interpreter that runs the TAC.
