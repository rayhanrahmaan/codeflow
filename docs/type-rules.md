# Phase 5: Type Rules and Semantic Checks

Code: [`src/compiler/semantic/typeRules.ts`](../src/compiler/semantic/typeRules.ts) (the rules
as pure functions), [`semanticAnalyzer.ts`](../src/compiler/semantic/semanticAnalyzer.ts) (the
tree walk), [`checklist.ts`](../src/compiler/semantic/checklist.ts) (the UI checklist).
Tests: [`tests/unit/semantic.test.ts`](../tests/unit/semantic.test.ts)

> **Scope.** These are the **mini** rules. The C, C++ and Java rules (more types, functions,
> arrays, SEM008-SEM020, SEMW04-SEMW05) are in [language-support.md](language-support.md)
> sections 3.6 and 9.

The language has three types: `int`, `float`, `bool`. `int` and `float` are **numeric**.

## 1. Expression types

| Expression | Allowed operand types | Result | Error if violated |
|---|---|---|---|
| `a + b`, `a - b`, `a * b`, `a / b` | `int, int` | `int` | `SEM004` |
| | any mix of `int`/`float` | `float` | |
| `a % b` | `int, int` only | `int` | `SEM004` |
| `a < b`, `a > b`, `a <= b`, `a >= b` | numeric, numeric | `bool` | `SEM004` |
| `a == b`, `a != b` | both numeric, **or** both `bool` | `bool` | `SEM004` |
| `a && b`, `a \|\| b` | `bool, bool` | `bool` | `SEM007` |
| `!a` | `bool` | `bool` | `SEM007` |
| `-a` | `int` → `int`, `float` → `float` | numeric | `SEM004` |
| integer / float / `true` `false` literal | | `int` / `float` / `bool` | |
| variable `x` | | declared type of `x` | `SEM001` / `SEM003` |

Notes:
- `int / int` is `int` (integer division), as in C.
- `1 == 1.0` is allowed (both numeric). `true == 1` is not.
- `print` accepts any type.

## 2. Assignment compatibility

Applies to `x = e;` **and** to declaration initializers `int x = e;`.

| Variable type ← value type | Allowed? | Why |
|---|---|---|
| same type | ✅ | |
| `float` ← `int` | ✅ | implicit **widening**: no information is lost |
| `int` ← `float` | ❌ `SEM005` | would silently drop the fractional part |
| `bool` ← `int`/`float` | ❌ `SEM005` | different kinds of value |
| `int`/`float` ← `bool` | ❌ `SEM005` | different kinds of value |

Example: `bool b = 5 + 3.2;`. `5 + 3.2` is `float` (int/float mix), so this is
`Cannot assign 'float' to variable 'b' of type 'bool'` (SEM005).

## 3. Conditions

The condition of `if` and `while` **must** be `bool`. `while (x)` with `int x` is `SEM006`,
because there is no implicit conversion from numbers to `bool` (unlike C).

## 4. Scope rules

- The global scope is `#0`, nesting level 0. Each `{ }` block opens a new scope (`#1`, `#2`, …)
  with nesting level = depth.
- A variable must be **declared before use**. The program is analyzed top to bottom, so a use
  on an earlier line than the declaration is `SEM001`.
- A name may be declared **once per scope** (`SEM002`). An inner scope **may** reuse an outer
  name (shadowing, warning `SEMW01`); inside the block the inner variable wins.
- A variable declared inside a block is **not visible after the block closes**. Using it is
  `SEM003` (scope violation), not `SEM001`.
- In `int x = <expr>;` the initializer is checked **before** `x` is declared, so
  `int x = x + 1;` reports `x` as undeclared.
- An `if`/`while` body without braces does **not** open a scope (only `{ }` does). So
  `if (c) int x = 1;` declares `x` in the enclosing scope.

### Scope violation vs. undeclared variable

When `lookup(name)` fails (the name is not in any **open** scope), the analyzer asks the symbol
table `findInClosedScopes(name)`:

- found in a closed scope → `SEM003`: *"Variable 'temp' is not visible here; it was declared at
  line 9 inside block scope #2, which has ended"*
- not found anywhere → `SEM001`: *"Variable 'z' is used but never declared"*

## 5. Error and warning codes

| Code | Severity | Rule | Example message |
|---|---|---|---|
| `SEM001` | error | Undeclared variable | `Variable 'z' is used but never declared` |
| `SEM002` | error | Redeclaration in the same scope | `Variable 'x' is already declared in this scope (first declared at line 2)` |
| `SEM003` | error | Scope violation | `Variable 'temp' is not visible here; it was declared at line 9 inside block scope #2, which has ended` |
| `SEM004` | error | Type mismatch in expression | `Operator '+' cannot be applied to 'bool' and 'int'` |
| `SEM005` | error | Invalid assignment | `Cannot assign 'float' to variable 'count' of type 'int'` |
| `SEM006` | error | Non-boolean condition | `Condition of 'while' must be 'bool' but found 'int'` |
| `SEM007` | error | Invalid logical / unary operand | `Operator '&&' requires bool operands but found 'int'` |
| `SEMW01` | warning | Shadowing | `Variable 'x' shadows the variable declared at line 1 in scope #0` |
| `SEMW02` | warning | Used before any assignment | `Variable 'x' is used before any value is assigned to it` |
| `SEMW03` | warning | Division by literal zero | `Division by zero: the right operand of '/' is the literal 0` |

Positions: operator errors (`SEM004`, `SEM007`) point at the **operator**. Declaration and
assignment errors point at the start of the statement. Condition errors point at the condition.
Undeclared/scope errors point at the **variable use**. Every use is reported, so two uses of an
undeclared `z` give two `SEM001` errors.

`SEMW02` is **flow-insensitive**: it warns if no assignment to the variable appears earlier in
the source text. It is reported at most once per variable. Warnings never block TAC generation.

## 6. Avoiding error cascades: the `"error"` type

When an expression already has a reported error, its type becomes the internal type `"error"`.
Every rule that receives `"error"` **stays silent**:

| Situation | Without the rule | With the rule |
|---|---|---|
| `int y = (z + 1) * 2;` (z undeclared) | SEM001 + SEM004 + SEM004 + SEM005 | **SEM001 only** |
| `int x = true * 2;` | SEM004 + SEM005 | **SEM004 only** |
| `if (missing) …` | SEM001 + SEM006 | **SEM001 only** |

The type to continue with after an operand error:

- comparison and logical operators (`< > <= >= == != && || !`) **always** produce `bool`, so the
  analyzer continues with `bool`. In `bool b = (true < 1) && false;` only the `<` is reported.
- arithmetic and unary minus continue with `"error"`, because the intended result type is
  unknown.

## 7. Validation checklist (UI)

`buildChecklist(errors)` returns one row per rule `SEM001`–`SEM007`, e.g.
`{ rule: "Undeclared variables", code: "SEM001", passed: true, count: 0 }`.
