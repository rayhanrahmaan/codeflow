# Phase 6: Three-Address Code (TAC)

Code: [`src/compiler/codegen/tacTypes.ts`](../src/compiler/codegen/tacTypes.ts),
[`tacGenerator.ts`](../src/compiler/codegen/tacGenerator.ts),
[`tacPrinter.ts`](../src/compiler/codegen/tacPrinter.ts)
Tests: [`tests/unit/codegen.test.ts`](../tests/unit/codegen.test.ts)

> **Scope.** This document covers the **mini** instructions. Functions (`func`, `param`,
> `call`, `return`), arrays, `read` and formatted `print` for C, C++ and Java, and the VM that
> runs the TAC, are in [language-support.md](language-support.md) sections 8 and 9.

Three-address code is a simple intermediate representation. Each instruction has **at most one
operator** and **at most three addresses** (names). Complex expressions are broken into steps,
and each intermediate result is stored in a compiler-generated **temporary** (`t1`, `t2`, …).
Control flow uses **labels** (`L1`, `L2`, …) and jumps.

TAC is generated **only if the lexer, parser and semantic analyzer reported no errors**.
Warnings do not block it.

## 1. Instruction set

| Kind | Text form | Meaning |
|---|---|---|
| `Assign` | `x = y` | copy a value |
| `BinaryOp` | `t = a op b` | `op` is one of `+ - * / % < > <= >= == != && \|\|` |
| `UnaryOp` | `t = -a`, `t = !a` | negation / logical not |
| `Label` | `L1:` | jump target (not executed) |
| `Goto` | `goto L1` | unconditional jump |
| `IfFalseGoto` | `ifFalse t goto L2` | jump if `t` is false, otherwise fall through |
| `Print` | `print x` | output a value |

**Operands** are variable names (`x`), temporaries (`t1`), or literals written exactly as in the
source (`10`, `2.50`, `true`).

Every instruction also stores `sourceLine`, the line of the source code it came from. The UI
uses it to highlight the matching source line.

## 2. Temporaries and labels

- `newTemp()` returns `t1`, `t2`, … A new temporary is created for **every operator**
  (binary or unary).
- `newLabel()` returns `L1`, `L2`, … Labels are allocated when the `if`/`while` statement
  starts, before its condition and body are generated. So an outer statement always has
  lower label numbers than the statements nested inside it.
- Both counters **restart at 1 for every compilation**.

## 3. Translation schemes

`code(e)` means "the instructions for `e`", and `te` means "the operand holding the value of
`e`".

### Expressions (post-order)

| Source | TAC | Result operand |
|---|---|---|
| literal `5`, `2.5`, `true` | (none) | the literal itself |
| variable `x` | (none) | `x` |
| `-e` / `!e` | `code(e)`; `tN = -te` | `tN` |
| `e1 op e2` | `code(e1)`; `code(e2)`; `tN = te1 op te2` | `tN` |

The operands are generated **first** (left, then right), and then the operator. This is a
post-order walk of the AST. Precedence is already encoded in the tree shape, so no extra work is
needed: `a + b * 2` is `+(a, *(b, 2))`, so `b * 2` is computed first.

`&&`, `||` and `!` are translated as ordinary operations (`t = a && b`). Both operands are
always evaluated: there is no short-circuit evaluation. This keeps the generator simple and
matches the instruction set above. (A short-circuit version would turn `a && b` into jumps:
`ifFalse a goto Lfalse; …`. It is a possible extension and is not implemented.)

### Statements

| Source | TAC |
|---|---|
| `int x;` | (nothing) |
| `int x = e;` | `code(e)`; `x = te` |
| `x = e;` | `code(e)`; `x = te` |
| `print e;` | `code(e)`; `print te` |
| `{ S1 S2 … }` | `code(S1)`; `code(S2)`; … (scopes do not exist in TAC) |

`int` → `float` widening needs no instruction: `float f = 3;` becomes `f = 3`.

### `if (c) S`

```
    code(c)
    ifFalse tc goto Lend
    code(S)
Lend:
```

### `if (c) S1 else S2`

```
    code(c)
    ifFalse tc goto Lelse
    code(S1)
    goto Lend          // skip the else part
Lelse:
    code(S2)
Lend:
```

### `while (c) S`

```
Lstart:
    code(c)
    ifFalse tc goto Lend
    code(S)
    goto Lstart        // back to re-test the condition
Lend:
```

**Why does `while` need two labels?** `Lstart` is where the program jumps **back** to after each
iteration, to test the condition again. `Lend` is where it jumps **out** when the condition is
false. An `if` without `else` needs only one label, because it never jumps backwards.

## 4. Worked examples (golden tests)

### Manual Section 4.6

```
int a;            a = 5
int b;            b = 10
int c;            t1 = b * 2
a = 5;            t2 = a + t1
b = 10;           c = t2
c = a + b * 2;
```

### Manual Section 5.5

| Source | TAC |
|---|---|
| `int x; int y; bool flag;` | (nothing) |
| `x = 10;` | `x = 10` |
| `y = 0;` | `y = 0` |
| `flag = true;` | `flag = true` |
| `while (x > 0) {` | `L1:` <br> `t1 = x > 0` <br> `ifFalse t1 goto L2` |
| `y = y + x;` | `t2 = y + x` <br> `y = t2` |
| `x = x - 1;` | `t3 = x - 1` <br> `x = t3` |
| `}` | `goto L1` <br> `L2:` |
| `if (flag == true) {` | `t4 = flag == true` <br> `ifFalse t4 goto L3` |
| `print y;` | `print y` |
| `} else {` | `goto L4` <br> `L3:` |
| `print x;` | `print x` |
| `}` | `L4:` |

### Else-if chain

`if (g >= 90) print 1; else if (g >= 50) print 2; else print 3;`. The inner `if` is the
`else` branch of the outer one, so it gets its own labels inside the outer `Lelse … Lend`:

```
t1 = g >= 90
ifFalse t1 goto L1
print 1
goto L2
L1:
t2 = g >= 50
ifFalse t2 goto L3
print 2
goto L4
L3:
print 3
L4:
L2:
```

## 5. Shadowed variables

TAC has no scopes, so two different variables with the same source name would clash. The rule
(implemented in [`tacNames.ts`](../src/compiler/codegen/tacNames.ts)):

- A variable that does **not** shadow anything keeps its source name. This includes the manual
  examples, so the golden outputs are unchanged. Sibling blocks that reuse a name (for example
  `{ int t; } { int t; }`) are not shadowing either, so both stay `t`.
- A variable that **shadows** a visible outer variable is renamed `name_<scopeId>`. The scope id
  is the same number the symbol table shows (global `#0`, then `#1`, `#2`, … per block in
  source order).
- If that name is already used by a source variable (someone wrote `int x_1;`), a counter is
  appended: `x_1_2`, `x_1_3`, …
- The initializer of a declaration is generated **before** the new name is registered, so in
  `int x = x + 1;` the right-hand `x` is still the outer variable (the semantic analyzer uses the
  same order).

```
int x = 1;              x = 1
{                       (block scope #1)
  int x = 2;            x_1 = 2
  print x;              print x_1
  {                     (block scope #2)
    int x = 3;          x_2 = 3
    print x;            print x_2
  }
  x = x + 1;            t1 = x_1 + 1
                        x_1 = t1
}
print x;                print x
```
