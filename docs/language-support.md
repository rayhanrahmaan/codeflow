# Language Support

CodeFlow accepts four **language modes**: `mini`, `c`, `cpp` and `java`.

The C, C++ and Java modes are a **practical subset** of each language. They are not the full
language, and they are not a replacement for `gcc`, `g++` or `javac`. The subset is big enough to
write the programs of a first programming course: variables, arithmetic, conditions, loops,
functions, recursion, one-dimensional arrays, and console input and output.

Every mode runs the same six phases (Lexer → Parser → AST → Symbol Table → Semantic → TAC) and
produces the **same AST and TAC node types**. A TAC interpreter (virtual machine) then runs the TAC
in the browser. Nothing is sent to an external compiler or execution service.

When a program uses a feature outside the subset, the compiler reports error **UNS001** with a
message that names the feature and the language, for example:

```
[Line 3:5] Syntax Error UNS001: Pointers are not supported in this compiler (C mode)
```

## 1. Choosing a mode

| Mode | `compile()` argument | Editor tab     | CLI file extensions   |
| ---- | -------------------- | -------------- | --------------------- |
| Mini | `"mini"` (default)   | `program.mini` | `.mini`               |
| C    | `"c"`                | `main.c`       | `.c`                  |
| C++  | `"cpp"`              | `main.cpp`     | `.cpp`, `.cc`, `.cxx` |
| Java | `"java"`             | `Main.java`    | `.java`               |

```ts
compile(source); // mini, exactly as before language modes existed
compile(source, "cpp"); // C++ subset
```

In the web app, the **Mini | C | C++ | Java** switch in the header picks the mode. The editor tab,
the highlighting (our own lexer in that mode) and the sample list follow the switch.

The CLI picks the mode from the file extension (`npm run compile -- main.c`). An unknown
extension is compiled as mini.

## 2. Mini mode

Mini mode is the original lab language and is **unchanged**: `int`, `float`, `bool`, `if`/`else`,
`while`, `print`, blocks. See [grammar.md](grammar.md) and [type-rules.md](type-rules.md). All
existing tests and golden files are kept as they are. New keywords such as `for`, `do`, `break`
or `char` are **not** keywords in mini mode; there they are ordinary identifiers, as before.

## 3. Shared core (C, C++ and Java)

### 3.1 Types

| Type           | C                   | C++         | Java              | Notes                                           |
| -------------- | ------------------- | ----------- | ----------------- | ----------------------------------------------- |
| `int`          | yes                 | yes         | yes               | 32-bit; overflow wraps as in Java               |
| `float`        | yes                 | yes         | yes               | stored as a JavaScript number                   |
| `double`       | yes                 | yes         | yes               | stored as a JavaScript number                   |
| `bool`         | yes (`<stdbool.h>`) | yes         | —                 | values `true`, `false`                          |
| `boolean`      | —                   | —           | yes               | the Java name for `bool`                        |
| `char`         | yes                 | yes         | yes               | a small integer; literals such as `'a'`, `'\n'` |
| `void`         | yes                 | yes         | yes               | function return type only                       |
| string literal | `printf` only       | `cout` only | `System.out` only | not a value type                                |

### 3.2 Operators

Standard C precedence, from lowest to highest:

| Level | Operators                                      | Associativity |
| ----- | ---------------------------------------------- | ------------- |
| 1     | `=` `+=` `-=` `*=` `/=` `%=`                   | right         |
| 2     | `\|\|`                                         | left          |
| 3     | `&&`                                           | left          |
| 4     | `==` `!=`                                      | left          |
| 5     | `<` `>` `<=` `>=`                              | left          |
| 6     | `+` `-`                                        | left          |
| 7     | `*` `/` `%`                                    | left          |
| 8     | prefix `!` `-` `++` `--`                       | right         |
| 9     | postfix `++` `--`, call `f(...)`, index `a[i]` | left          |

`++` and `--` work as statements (`i++;`) and inside expressions (`a[i++] = 0;`). Their operand
must be a variable or an array element.

### 3.3 Statements

- Declarations with an optional initializer, several variables in one declaration:
  `int a = 1, b, c = a + 2;`
- Assignment and compound assignment, `if`/`else`, `while`, `do … while`, `for`, `break`,
  `continue`, `return`, blocks `{ … }` with their own scope.
- Expression statements: calls (`show(x);`) and increments (`i++;`).
- In a `for` statement the init part may declare variables (`for (int i = 0; …)`). They are
  scoped to the loop. Every part of the header may be empty (`for (;;)`).
- `x = e;` gives the same `Assign` AST node as in mini. Other expression statements give an
  `ExprStmt` node; one without an effect (`x + 1;`) is warning SEMW05.
- `&&` and `||` short-circuit: the right side runs only if the left side does not decide the
  result (TAC uses `ifFalse`/`ifTrue` jumps). In mini they stay plain TAC operations.
- Not supported: the empty statement `;`, the comma operator (`i++, j--`), `switch`.

### 3.4 Functions

- Definitions with a return type (`int`, `float`, `double`, `bool`/`boolean`, `char`, `void`) and
  value parameters. Calls and recursion are supported.
- Functions are declared at the top level (C, C++) or as `static` methods of `Main` (Java). A
  function may be called before its definition in the file.
- A function has one scope for its parameters and the outer statements of its body, so a local
  cannot redeclare a parameter. Code inside a function cannot see variables declared outside it.
- The missing-return check is syntactic (like Java): `if` without `else` may fall through;
  `while (true)` / `for (;;)` without `break` never ends.
- Checks: calling an undefined function, wrong argument count, wrong argument type, `return`
  type mismatch, `return;` in a non-void function, a value returned from a `void` function, and a
  non-void function that can reach its end without `return`.

### 3.5 Arrays

- One-dimensional, fixed-size arrays of `int`, `float`, `double`, `char` and `bool`.
- The size must be a positive integer literal: `int a[5];` (C, C++), `int[] a = new int[5];`
  (Java). Initializer lists are supported: `int a[3] = {1, 2, 3};`, `int[] a = {1, 2, 3};`,
  `int[] a = new int[] {1, 2, 3};`. Java also accepts `int a[] = ...` and has `a.length`.
- The index must be an `int` (or `char`). A constant index outside the bounds is a compile-time
  error; any other index is checked when the program runs.
- Arrays cannot be assigned as a whole, returned, or passed to functions.

### 3.6 Type rules

| Rule                                       | C / C++                    | Java                        |
| ------------------------------------------ | -------------------------- | --------------------------- |
| `int`/`char` → `float`/`double` (widening) | allowed                    | allowed                     |
| `float`/`double` → `int` (narrowing)       | allowed, **warning**       | **error**                   |
| `int` used as a condition                  | allowed (non-zero is true) | **error** (needs `boolean`) |
| `bool` and numbers mixed in arithmetic     | allowed (`true` is 1)      | **error**                   |
| `char` in arithmetic                       | a small integer            | a small integer             |
| `double` → `float`, `int` → `char`         | allowed silently           | **error**                   |
| `%` on `float`/`double`                    | **error**                  | allowed                     |
| literal `2.5`                              | `double`                   | `double`                    |

`char c = 65;` is therefore an error in Java mode (real Java accepts it for constants).
`++`/`--` work on `int`, `char`, `float` and `double` variables, not on `bool`. Compound
assignment converts its result back to the variable's type silently (`int i; i += 2.5;`), as C and
Java do.

The checks of mini mode still apply: undeclared variable, redeclaration in the same scope, use
outside its scope, type mismatch, invalid assignment.

## 4. C mode

```c
#include <stdio.h>
#include <stdbool.h>

int factorial(int n) {
    if (n <= 1) return 1;
    return n * factorial(n - 1);
}

int main(void) {
    int n;
    scanf("%d", &n);
    printf("%d! = %d\n", n, factorial(n));
    return 0;
}
```

- **Program form:** only `#include` lines and function definitions at the top level. A global
  variable or a statement outside a function is UNS001. Function prototypes
  (`int f(int x);`) are UNS001 too; they are not needed, because a function can be called
  before its definition.
- **Headers:** only `#include <stdio.h>` and `#include <stdbool.h>` (or with `"..."`). Any other
  header, and any other preprocessor line (`#define`, `#if`, ...), is UNS001. A malformed
  `#include`, or one inside a function, is SYN012.
- **Required headers (SEM017):** `printf`/`scanf` need `<stdio.h>`; `bool`, `true` and `false`
  need `<stdbool.h>`. Reported once per header.
- **Entry point (SEM019):** `int main(void)` or `int main()` must exist, return `int` and have no
  parameters. `main` may end without `return` (it then returns 0); every other non-void function
  needs a `return` on every path (SEM013).
- **Output:** `printf("format", args...);` as a statement. Conversions `%d %i` (int, char, bool),
  `%f %lf` (float, double), `%c` (char, int), `%s` (a string literal argument only), `%%`;
  optional flags `-` and `0`, a width and a precision (`%5d`, `%-8s`, `%05d`, `%.2f`, `%.3d`).
  Escapes in strings: `\n \t \r \0 \\ \' \"`. The parser checks that the number of conversions
  equals the number of arguments (SYN011); the semantic phase checks each type (SEM018).
- **Input:** `scanf("format", &x, &a[i], ...);` as a statement. Conversions `%d %i` (into
  `int`), `%f` (`float`), `%lf` (`double`), `%c` (`char`), separated by spaces only; the type must
  match exactly (SEM018). Each argument must be `&` + a variable or array element (SYN011
  otherwise). `&` anywhere else is UNS001. In this VM `%c` skips blanks (like `" %c"` in C).
- **Strings:** a string literal is allowed only as the `printf` format or a `%s` argument.

## 5. C++ mode

```cpp
#include <iostream>
using namespace std;

int main() {
    int a, b;
    cin >> a >> b;
    cout << "sum = " << a + b << endl;
    return 0;
}
```

- **Program form:** as in C: only `#include` lines, `using namespace std;` and function
  definitions at the top level. Global variables, statements outside a function and prototypes
  are UNS001.
- **Headers:** only `#include <iostream>`. Any other header is UNS001. A `#include` or `using`
  line inside a function is SYN012.
- **Namespace:** `using namespace std;` at the top level, or the prefix `std::` on each name
  (`std::cout`, `std::cin`, `std::endl`). Other namespaces, `using std::cout;` and other `std::`
  names (`std::string`, `std::max`) are UNS001.
- **Required header and namespace (SEM017):** `cout`/`cin` need `<iostream>`; an unqualified
  `cout`, `cin` or `endl` needs `using namespace std;`. Each is reported once.
- **Entry point (SEM019):** `int main()` (also `int main(void)`) must exist and return `int`.
  `main` may end without `return`; other non-void functions may not (SEM013).
- **Output:** `cout << item << item … ;` as a statement. An item is a string literal, `endl`
  (prints `\n`), or an expression. As in C++, `<<` binds tighter than comparisons, so
  `cout << a + b` works but a comparison needs parentheses: `cout << (a < b)`. A `void` value
  is SEM018. `cout` without `<<` is SYN011.
- **Input:** `cin >> target >> target … ;` as a statement. A target is a variable or an array
  element (`cin >> a[i]`); anything else is SYN011.
- **Built in:** `bool`, `true`, `false` (no header needed).
- **Not operators here:** `<<` and `>>` only follow `cout` and `cin`; as shift operators
  (`x << 2`) they are UNS001. A single `:` is an invalid character (LEX001); `::` only follows
  `std`.
- **Casts** (`(double) x`) are UNS001 in C and C++; write `1.0 * x`.

## 6. Java mode

```java
import java.util.Scanner;

public class Main {
    static int square(int x) {
        return x * x;
    }

    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int n = sc.nextInt();
        System.out.println("square = " + square(n));
    }
}
```

- **Program shape:** `import` lines, then exactly one class named `Main` (`public class Main`
  or `class Main`). Code outside the class is SYN013; a second class is UNS001; another class
  name is SYN013 (the file is `Main.java`).
- **Methods:** `static` methods only (an instance method, a field or a nested class is UNS001).
  `public`, `private`, `protected` and `final` are accepted and ignored. A method may be called
  as `f(x)` or `Main.f(x)`.
- **Entry point (SEM019):** `public static void main(String[] args)`. `String[] args` is the only
  `String` the subset allows; `args` cannot be used.
- **Imports:** only `import java.util.Scanner;` or `import java.util.*;` (other imports are
  UNS001). A Scanner without either is SEM017.
- **Output:** `System.out.println(e)`, `System.out.println()`, `System.out.print(e)`, one
  argument (SYN011 otherwise). An argument with a string literal is a `+` chain evaluated as
  Java does, from left to right: `"x = " + a + b` prints a then b, `a + b + "!"` prints their
  sum. `-` after a string is SYN011 (write `"x = " + (a - b)`). A string in parentheses, or
  anywhere but a print argument, is UNS001. A `void` value is SEM018.
- **Input:**
  ```java
  Scanner sc = new Scanner(System.in);   // any name; more than one is fine
  int a = sc.nextInt();
  double d = sc.nextDouble();
  float f = sc.nextFloat();
  boolean b = sc.nextBoolean();
  ```
  A Scanner read is an expression: `a[i] = sc.nextInt();`, `sum += sc.nextInt();` and
  `sc.nextInt();` (skips a value) work. A Scanner must be declared earlier in the same method
  (SEM001). Other methods (`nextLine`, `next`, `hasNextInt`, `close`) are UNS001.
- **Arrays:** `int[] a = new int[5];`, `double[] d = {1.5, 2.5};`, `a.length`. A declaration
  without `= new ...` or `= { ... }` is SYN010; `new double[3]` for an `int[]` is SYN010.
- `boolean`, `true`, `false`. `final` local variables need an initializer (UNS001 otherwise);
  any later assignment, `+=`, `++` or `--` to them is SEM020. `final` arrays are plain arrays.
- **Types:** Java's strict rules (section 3.6). A class name the subset does not know
  (`Object o`, `String s`) is UNS001. Casts are UNS001. Error messages write `boolean`; the
  AST, symbol table and TAC views show the shared internal name `bool`.

## 7. Not supported

Using any of these reports **UNS001** with a "not supported in this compiler" message.

| Area      | Not supported                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| All modes | pointers and references (`int *p`, `int &r`), `struct`, `union`, `enum`, `typedef`, multi-dimensional arrays, variable-length arrays, global variables, `switch`, `goto`, the ternary `?:`, the comma operator, casts, `sizeof`, bitwise operators (`& \| ^ ~ << >>` outside `cout`/`cin`), `long`, `short`, `unsigned`, `const`, `static` locals, string variables, function pointers, overloading, default arguments, variadic functions                                                                                                                           |
| C         | headers other than `<stdio.h>`/`<stdbool.h>`, `#define` and other directives, prototypes, `malloc`/`free` and other library functions (`strlen`, `pow`, `rand`, `puts`, `getchar`, `exit`, ...), conversions `%x %e %g %u %p %ld`, `%s` and widths in `scanf`, text in a `scanf` format, `printf`/`scanf` inside expressions, `char` arrays initialized from strings                                                                                                                                                                                                 |
| C++       | classes, `struct`, templates, `vector`, `string`, `new`/`delete`, `nullptr`, `this`, references, namespaces other than `using namespace std;`, `using` declarations (`using std::cout;`), `std::` names other than `cout`/`cin`/`endl`, `cerr`, `getline`, stream manipulators (`setw`, `setprecision`, `fixed`), `printf`/`scanf`, library functions (`sqrt`, `pow`, `abs`, `max`, `min`, `swap`, `sort`, `rand`, `exit`), exceptions, lambdas, `auto`                                                                                                              |
| Java      | other classes, nested classes, inheritance (`extends`, `implements`), interfaces, enums, records, objects (`new` other than `new int[n]` and `new Scanner(System.in)`, `null`, `this`), instance methods, fields, `String` variables and parameters, wrapper classes (`Integer`), `ArrayList` and other collections, `Math`, `Random`, `System.out.printf`, `System.err`, `Scanner` methods other than `nextInt`/`nextDouble`/`nextFloat`/`nextBoolean`, other imports, `final` without an initializer, `long`/`short`/`byte`, `var`, exceptions, generics, `switch` |

## 8. Runtime (TAC interpreter)

The VM in `src/compiler/vm/` runs the TAC of an error-free program, one instruction at a time
(no `eval`, no `Function`, no external service).

```ts
compile(source, "c", { run: true, stdin: "3 4" }).run; // { stdout, errors, steps }
runProgram(compile(source, "c"), { stdin: "3 4", maxSteps: 1_000_000 });
```

```
npm run compile -- main.c --run --stdin "3 4"     # or --stdin-file input.txt, --max-steps N
```

CLI exit codes: 0 ok, 1 compile errors, 2 usage problem, 3 runtime error.

- **Start:** code outside functions runs first (function bodies are skipped; in C, C++ and
  Java there is none). Then `main` is called if the program has one. The program ends when `main` returns.
- **Output:** `printf` writes exactly its format (no newline of its own). `%f` uses JavaScript's
  `toFixed`, which matches C except for exact binary ties (`0.125` with `%.2f` prints `0.13`;
  most C libraries print `0.12`). Infinity and NaN print as `inf`, `-inf`, `nan`.
- **Values:** `int` is 32-bit and wraps on overflow; `/` on integers drops the fraction toward
  zero and `%` keeps the sign of the left side (as in C and Java). `float` and `double` are
  JavaScript numbers (64-bit). `char` is a character code. Storing a value converts it to the
  variable's declared type (`float f = 3;` holds 3.0; `int x = 2.9;` holds 2).
- **Initial values:** variables and array elements start at 0, 0.0, `'\0'` or `false` (real C
  leaves them undefined).
- **Calls:** arguments are passed by value; each call has its own variables. At most 10,000
  nested calls.
- **Input:** a stdin string (the **stdin** box in the UI). Values are separated by whitespace;
  `int` accepts `-42`, `double` accepts `2.5`, `bool` accepts `true`/`false`/`1`/`0` (C++'s
  `cin` accepts only `1`/`0` by default), `char` takes the next non-blank character (like
  `cin >> c`).
- **Runtime errors** (execution stops at the first one; earlier output is kept):
  integer division or modulo by zero, array index out of bounds, input ended, invalid input,
  call stack overflow, and **execution limit reached** after 1,000,000 instructions (stops
  infinite loops). Floating-point division by zero gives `Infinity`, as in C and Java.
- **Result:** `{ stdout, errors, steps }`, where `steps` counts executed instructions.
- `float` and `double` print with six decimals in `printf("%f")`, like C. `cout` prints them
  like C++'s default format (C's `%g`: at most 6 significant digits, no trailing zeros):
  `2.5`, `2`, `0.333333`, `1e+07`. `cout` prints a `bool` as `1`/`0` and a `char` as the
  character. `System.out` prints like Java's `String.valueOf`: a `double` as `Double.toString`
  (`3.0`, `2.5`, `0.3333333333333333`, `1.0E7`, `1.0E-4`, `Infinity`, `NaN`), a `boolean` as
  `true`/`false`, a `char` as the character. A `float` is computed and printed like a `double`
  (real Java rounds it to 32 bits: `Float.toString`). Mini's `print` shows `3.0` for a whole
  float.

## 9. Error codes added by language modes

| Code   | Phase    | Meaning                                                                                                                                  |
| ------ | -------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| UNS001 | syntax   | Feature not supported in this compiler (names the feature and language)                                                                  |
| LEX006 | lexical  | Malformed character literal: empty, unterminated, more than one character, unknown escape                                                |
| LEX007 | lexical  | Malformed string literal: no closing `"` on the line, or an unknown escape                                                               |
| SYN008 | syntax   | Invalid assignment target: the left side of `=`/`+=`/... or the operand of `++`/`--` is not a variable                                   |
| SYN009 | syntax   | A function defined inside another function or block                                                                                      |
| SYN010 | syntax   | Malformed array declaration or access: missing `]`, no size and no initializer, indexing a non-variable                                  |
| SYN011 | syntax   | Malformed I/O: C `printf`/`scanf` (no format, count differs, missing `&`); C++ `cout`/`cin` without `<<`/`>>` or with a bad `cin` target |
| SYN012 | syntax   | Malformed `#include`, or a `#include` / `using namespace std;` line inside a function                                                    |
| SYN013 | syntax   | Java: malformed import, class or method header; code outside `class Main`; a class not named `Main`                                      |
| SEM008 | semantic | `break` or `continue` outside a loop                                                                                                     |
| SEM009 | semantic | Call of an undefined function, or of a variable                                                                                          |
| SEM010 | semantic | Wrong number of arguments                                                                                                                |
| SEM011 | semantic | Argument type does not fit the parameter                                                                                                 |
| SEM012 | semantic | Invalid `return`: outside a function, value in a `void` function, missing value, wrong type                                              |
| SEM013 | semantic | A non-void function can reach its end without `return` (`main` is exempt in C and C++)                                                   |
| SEM014 | semantic | Invalid array use: whole array as a value, indexing a non-array, size ≤ 0, too many initial values                                       |
| SEM015 | semantic | Array index is not an integer                                                                                                            |
| SEM016 | semantic | Constant index out of bounds (`a[5]` with size 5, `a[-1]`)                                                                               |
| SEM017 | semantic | Missing `#include` (C: `<stdio.h>`, `<stdbool.h>`; C++: `<iostream>`), C++ `using namespace std;`, or Java `import java.util.Scanner;`   |
| SEM018 | semantic | C: a printf/scanf conversion does not match its argument's type; C++ `cout` / Java `System.out` of a `void` value                        |
| SEM019 | semantic | C, C++: no `int main()`, or main returns another type or has parameters; Java: no `public static void main(String[] args)`               |
| SEM020 | semantic | Java: a `final` variable is assigned, compound-assigned, incremented or decremented                                                      |
| SEMW04 | warning  | C, C++: a `float`/`double` value stored in an `int`/`char`/`bool` drops the fraction                                                     |
| SEMW05 | warning  | Expression statement whose result is not used (`x + 1;`)                                                                                 |

New TAC instructions: `ifTrue t goto L` (do-while, short-circuit `||`); `func f(a, b):` ...
`end func`, `param x`, `t = call f, n` (or `call f, n`), `return x` / `return`, `array a[n]`,
`t = a[i]`, `a[i] = x`, `read x` (scanf; an element is read into a temporary, then stored), and
`print "x=%d\n", x` (printf: one format string plus the operands of its conversions; unlike
mini's `print x` it adds no newline). `cout` uses the same instruction with `%v`, "the value
in C++'s default format": `cout << "a=" << a << endl;` gives `print "a=%v\n", a`. Java's
`System.out.println("a=" + a)` gives the same instruction (`%v` is then Java's format), and
`int n = sc.nextInt();` gives `read t1` and `n = t1`. `a.length` is the array's size as a
constant. Java's class has no code of its own; its methods become `func` blocks. See [tac-spec.md](tac-spec.md).

## 10. Example programs

Every C, C++ and Java program below is a golden test in `tests/programs/<mode>/`: its
`.expected.txt` holds the full compiler report and, for a valid program, its output. Programs
that read input have a `.stdin.txt`. The web app offers the same files as samples of each mode,
and fills the stdin box from `.stdin.txt`.

| Sample                 | C                            | C++                                  | Java                            |
| ---------------------- | ---------------------------- | ------------------------------------ | ------------------------------- |
| Hello, World!          | `valid_hello.c`              | `valid_hello.cpp`                    | `valid_hello.java`              |
| Factorial (recursion)  | `valid_factorial.c`          | `valid_factorial.cpp`                | `valid_factorial.java`          |
| Array sum              | `valid_array_sum.c`          | `valid_array_sum.cpp`                | `valid_array_sum.java`          |
| Nested loops           | `valid_nested_loops.c`       | `valid_nested_loops.cpp`             | `valid_nested_loops.java`       |
| Two-number input       | `valid_input_sum.c`          | `valid_input_sum.cpp`                | `valid_input_sum.java`          |
| Extra program          | `valid_primes.c`             | `valid_averages.cpp` (`std::` names) | `valid_grades.java`             |
| Syntax error           | `syn_missing_semicolon.c`    | `syn_missing_semicolon.cpp`          | `syn_missing_semicolon.java`    |
| Semantic errors        | `sem_format_errors.c`        | `sem_stream_errors.cpp`              | `sem_type_errors.java`          |
| Not supported (UNS001) | `uns_unsupported_features.c` | `uns_unsupported_features.cpp`       | `uns_unsupported_features.java` |

```
npm run compile -- tests/programs/cpp/valid_input_sum.cpp --run --stdin "12 30"
```

After an intended change to the output, `npm run golden` rewrites the `.expected.txt` files;
review the diff before committing.
