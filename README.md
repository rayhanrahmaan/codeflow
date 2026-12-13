<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="public/logo-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="public/logo-light.svg" />
    <img src="public/logo-light.svg" alt="CodeFlow logo" width="380" />
  </picture>
</p>

<p align="center"><em>See how a compiler thinks: C, C++, Java and Mini in six visual phases.</em></p>

# CodeFlow

[![CI](https://github.com/rayhanrahmaan/codeflow/actions/workflows/ci.yml/badge.svg)](https://github.com/rayhanrahmaan/codeflow/actions/workflows/ci.yml)

**CodeFlow** is a web-based, interactive compiler for teaching, built for the
**Compiler Construction Lab, Metropolitan University, Bangladesh**. It compiles and runs a
practical subset of **C**, **C++** and **Java**, and the lab's own **mini-language**.

**Live demo:** <https://codeflow-lab.vercel.app>

You pick a language, type a program on the left and press **Run**. Every compiler phase is shown
on the right, and every token, tree node, symbol, diagnostic and TAC instruction is linked back to
its source line. The program's output appears under the editor.

All phases are **hand-written in TypeScript**. No Flex, Bison, Lex, Yacc, ANTLR or other
lexer/parser generator or parsing library is used. The compiler and the interpreter that runs the
program both work fully in the browser; there is no backend and no external compiler or
execution service.

| # | Phase | Technique | Design doc |
|---|---|---|---|
| 1 | Lexer | hand-written DFA scanner, maximal munch | [docs/lexer-dfa.md](docs/lexer-dfa.md) |
| 2 | Parser | recursive descent, panic-mode recovery | [docs/grammar.md](docs/grammar.md) |
| 3 | AST | one discriminated-union tree for every language; text, interactive tree, Graphviz DOT | [docs/grammar.md](docs/grammar.md) |
| 4 | Symbol table | scope stack with full scope history, function table | [docs/type-rules.md](docs/type-rules.md) |
| 5 | Semantic analysis | type, scope, function and I/O checks | [docs/type-rules.md](docs/type-rules.md) |
| 6 | TAC generation | three-address code with temporaries and labels | [docs/tac-spec.md](docs/tac-spec.md) |
| ▶ | Run | TAC interpreter (virtual machine) with a step limit | [docs/language-support.md](docs/language-support.md#8-runtime-tac-interpreter) |

How the pieces fit together: [docs/architecture.md](docs/architecture.md).

## Languages

| Mode | Editor tab | What you can write |
|---|---|---|
| Mini | `program.mini` | the lab manual's language: `int`, `float`, `bool`, `if`/`else`, `while`, `print`. Unchanged. |
| C | `main.c` | `#include <stdio.h>`, functions, recursion, arrays, loops, `printf`, `scanf` |
| C++ | `main.cpp` | `#include <iostream>`, `using namespace std;`, `cout`, `cin`, `endl`, functions, arrays |
| Java | `Main.java` | `public class Main`, `static` methods, `System.out.println`, `Scanner`, `final`, `int[]` |

```cpp
#include <iostream>
using namespace std;

int fact(int n) {
    if (n <= 1) {
        return 1;
    }
    return n * fact(n - 1);
}

int main() {
    for (int i = 1; i <= 6; i++) {
        cout << i << "! = " << fact(i) << endl;
    }
    return 0;
}
```

Each C-family mode is a **subset**, not the full language. Anything outside the subset
(pointers, classes, `string`, `vector`, `ArrayList`, ...) gives a clear error instead of a
wrong result:

```text
[Line 13:9] Syntax Error UNS001: Pointers are not supported in this compiler (C mode)
```

The exact subset of every mode, the type rules, the runtime behaviour and every error code are
in [docs/language-support.md](docs/language-support.md). The mini grammar is in
[docs/grammar.md](docs/grammar.md); it is fixed by the lab manual.

## Features

- **Language switch**: Mini | C | C++ | Java pills in the header. Each mode has its own samples:
  hello, factorial, array sum, nested loops, two-number input, compile errors and
  unsupported features.
- **Run panel** (under the editor): the **Run** button compiles the program and runs its TAC on
  the built-in virtual machine. The **stdin** box feeds `scanf`, `cin` and `Scanner`; the
  **Output** panel shows what the program printed, any runtime error with its line, and how
  many instructions ran.
- **Editor** with highlighting produced by *our own lexer* for the selected language,
  red/amber error lines, wavy underlines and gutter tooltips.
- **Pipeline bar**: six phase cards with status, error count and time. A **Walkthrough** button
  steps through the phases.
- **Tokens**: filterable, sortable table with category chips and search.
- **Parser**: colored parse trace with depth guides, rule filter, recovery notes, grammar drawer.
- **AST**: collapsible tree or text view; export to Graphviz (`Copy DOT`, `Download .dot`).
- **Symbol table**: variables grouped by scope, scope filter chips, scope tree.
- **Semantic**: validation checklist and every diagnostic with a "Why" explanation.
- **TAC**: numbered listing with source lines; `Copy TAC`, `Download .tac`.
- **Cross-highlighting**: hover anything to highlight its source line; click to jump there.
- Dark and light themes, keyboard shortcuts, 19 mini samples and 27 C, C++ and Java samples.

| Shortcut | Action |
|---|---|
| `Ctrl+Enter` | compile |
| `Ctrl+Shift+Enter` | compile and run |
| `Alt+1` … `Alt+6` | open a phase tab |
| `←` `→` on the language switch | change the language |
| `Esc` | close the sample dropdown |

## Getting started

Requirements: **Node.js 20 or newer** and npm.

```bash
npm install
npm run dev          # http://localhost:5179
```

## Commands

```bash
npm run dev        # start the dev server (http://localhost:5179)
npm test           # run all unit and golden tests once
npm run test:watch # re-run tests on file changes
npm run coverage   # tests + coverage of src/compiler/ (fails below 90%)
npm run lint       # ESLint
npm run build      # type-check and build the static site into dist/
npm run preview    # serve dist/ locally
npm run compile -- examples/sample.mini   # compile one file in the terminal
npm run golden     # regenerate the golden .expected.txt files after an intended change
make               # install + test + build (if make is installed)
```

### Command-line compiler

`npm run compile -- <file>` prints every phase (tokens, parse result, AST, symbol table,
diagnostics, TAC) and a summary. The language comes from the file extension: `.mini`, `.c`,
`.cpp` (also `.cc`, `.cxx`) or `.java`.

```bash
npm run compile -- examples/errors_demo.mini
npm run compile -- tests/programs/c/valid_input_sum.c --run --stdin "12 30"
npm run compile -- tests/programs/java/valid_grades.java --run --stdin-file tests/programs/java/valid_grades.stdin.txt
```

| Option | Meaning |
|---|---|
| `--run` | also run the program and print its output |
| `--stdin "text"` | the program's input (implies `--run`) |
| `--stdin-file path` | read the input from a file (implies `--run`) |
| `--max-steps N` | stop after N instructions (default 1,000,000) |

Exit code: `0` = success, `1` = compilation errors, `2` = usage error or file not found,
`3` = the program stopped with a runtime error.

## Testing

- **777 tests** in `tests/unit/` (Vitest): one file per phase, one per language mode
  (`cMode`, `cppMode`, `javaMode`), the virtual machine, the pipeline, UI helpers and panel
  rendering.
- **Golden tests**: each of the 19 `tests/programs/*.mini` files has an `.expected.txt` with
  the full compiler report. The 27 programs in `tests/programs/{c,cpp,java}/` also run on the
  VM (with `NAME.stdin.txt` as input) and their report ends with the program's output. A test
  fails if any output changes.
- **Purity test**: `src/compiler/` must not import anything outside itself (no libraries).
- **Coverage** of `src/compiler/` is about 99% of statements; CI requires at least 90%.

## Continuous integration and deployment

- [`.github/workflows/ci.yml`](.github/workflows/ci.yml): on every push and pull request:
  lint, type-check, tests with coverage, build, and a CLI smoke test.
- **Vercel** deploys the live site; there the site is built with base `/`.
- [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml): **manual only**
  (Actions → Deploy to GitHub Pages → Run workflow). Builds with base `/codeflow/` and
  publishes `dist/` to GitHub Pages; it needs **Settings → Pages → Source: GitHub Actions**.

## Project structure

```
src/compiler/     the compiler: pure TypeScript, zero runtime dependencies
  language.ts     the four modes and the LanguageRules that every phase reads
  lexer/          Phase 1    parser/   Phase 2 (+ trace, recovery, C/C++/Java I/O, UNS001)
  ast/            Phase 3    symbolTable/  Phase 4 (scopes + function table)
  semantic/       Phase 5    codegen/  Phase 6
  vm/             TAC interpreter: values, input, output formats, runtime errors
  diagnostics/    error codes, messages, explanations
  pipeline.ts     compile(source, language, options) -> CompilationResult
  report.ts       text report shared by the CLI and the golden tests
src/components/   React UI (displays CompilationResult, no compiler logic)
src/samples/      sample lists for the UI (sources come from tests/programs/)
tests/unit/       Vitest tests
tests/programs/   golden programs: *.mini, and c/, cpp/, java/ with expected output
examples/         example programs for the CLI
cli/              command-line driver and golden-file updater
public/           logo and favicon
docs/             design documents, viva guide, report outline
```

## Documentation

| Document | Contents |
|---|---|
| [architecture.md](docs/architecture.md) | data flow, modules, language rules, design decisions |
| [language-support.md](docs/language-support.md) | the C, C++ and Java subsets, runtime, error codes, what is not supported |
| [lexer-dfa.md](docs/lexer-dfa.md) | token table, DFA states and diagram, lexical errors |
| [grammar.md](docs/grammar.md) | EBNF grammar, precedence, FIRST sets, error recovery |
| [type-rules.md](docs/type-rules.md) | type rules, scope rules, semantic error codes |
| [tac-spec.md](docs/tac-spec.md) | TAC instruction set and translation schemes |
| [viva-guide.md](docs/viva-guide.md) | demo script and likely viva questions with answers |
| [report-outline.md](docs/report-outline.md) | structure for the written lab report |

## Team

| Name | ID | Role |
|------|----|------|
| Rayhan Rahman | _TBD_ | Author |
