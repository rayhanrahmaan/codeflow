<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="public/logo-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="public/logo-light.svg" />
    <img src="public/logo-light.svg" alt="CodeFlow logo" width="380" />
  </picture>
</p>

<p align="center"><em>See how a compiler thinks: C, C++, Java and Mini in six visual phases.</em></p>

# CodeFlow

[![CI](https://github.com/rayhanrahmaan/mini-compiler-visualizer/actions/workflows/ci.yml/badge.svg)](https://github.com/rayhanrahmaan/mini-compiler-visualizer/actions/workflows/ci.yml)

**CodeFlow** is a web-based, interactive compiler front-end for a small fixed teaching language, built for the
**Compiler Construction Lab, Metropolitan University, Bangladesh**.

**Live demo:** <https://rayhanrahmaan.github.io/mini-compiler-visualizer/>

You type a program on the left. Every compiler phase is shown on the right, and every token,
tree node, symbol, diagnostic and TAC instruction is linked back to its source line.

All six phases are **hand-written in TypeScript**. No Flex, Bison, Lex, Yacc, ANTLR or other
lexer/parser generator or parsing library is used. The compiler runs fully in the browser;
there is no backend.

| # | Phase | Technique | Design doc |
|---|---|---|---|
| 1 | Lexer | hand-written DFA scanner, maximal munch | [docs/lexer-dfa.md](docs/lexer-dfa.md) |
| 2 | Parser | recursive descent (LL(1)), panic-mode recovery | [docs/grammar.md](docs/grammar.md) |
| 3 | AST | discriminated-union tree; text, interactive tree, Graphviz DOT | [docs/grammar.md](docs/grammar.md) |
| 4 | Symbol table | scope stack with full scope history | [docs/type-rules.md](docs/type-rules.md) |
| 5 | Semantic analysis | type and scope checking, 7 errors + 3 warnings | [docs/type-rules.md](docs/type-rules.md) |
| 6 | TAC generation | three-address code with temporaries and labels | [docs/tac-spec.md](docs/tac-spec.md) |

How the pieces fit together: [docs/architecture.md](docs/architecture.md).

## The language

```c
int x;                 // types: int, float, bool
float rate = 2.5;
bool flag = true;
x = 10;
while (x > 0) {        // if / else, while, blocks with nested scopes
    x = x - 1;
}
if (flag == true) { print x; } else { print rate; }
/* operators: + - * / %   < > <= >= == !=   && || !   unary - */
```

The full grammar is in [docs/grammar.md](docs/grammar.md). The language is fixed by the lab
manual and is not extended.

## Features

- **Editor** with highlighting produced by *our own lexer*, red/amber error lines, wavy
  underlines and gutter tooltips.
- **Pipeline bar**: six phase cards with status, error count and time. A **Walkthrough** button
  steps through the phases.
- **Tokens**: filterable, sortable table with category chips and search.
- **Parser**: colored parse trace with depth guides, rule filter, recovery notes, grammar drawer.
- **AST**: collapsible tree or text view; export to Graphviz (`Copy DOT`, `Download .dot`).
- **Symbol table**: variables grouped by scope, scope filter chips, scope tree.
- **Semantic**: validation checklist and every diagnostic with a "Why" explanation.
- **TAC**: numbered listing with source lines; `Copy TAC`, `Download .tac`.
- **Cross-highlighting**: hover anything to highlight its source line; click to jump there.
- Dark and light themes, keyboard shortcuts, 19 sample programs.

| Shortcut | Action |
|---|---|
| `Ctrl+Enter` | compile |
| `Alt+1` … `Alt+6` | open a phase tab |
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
npm run golden     # regenerate tests/programs/*.expected.txt after an intended change
make               # install + test + build (if make is installed)
```

### Command-line compiler

`npm run compile -- <file>` prints every phase (tokens, parse result, AST, symbol table,
diagnostics, TAC) and a summary. Exit code: `0` = success, `1` = compilation errors,
`2` = usage error or file not found.

```text
$ npm run compile -- examples/errors_demo.mini
...
[Line 2:14] Lexical Error LEX001: Invalid character '$'
...
```

## Testing

- **300 tests** in `tests/unit/` (Vitest): one file per phase, plus pipeline, UI helpers and
  panel rendering tests.
- **Golden tests**: each `tests/programs/*.mini` has an `.expected.txt` with the full compiler
  report. A test fails if the output changes.
- **Purity test**: `src/compiler/` must not import anything outside itself (no libraries).
- **Coverage** of `src/compiler/` is about 99% of statements; CI requires at least 90%.

## Continuous integration and deployment

- [`.github/workflows/ci.yml`](.github/workflows/ci.yml): on every push and pull request:
  lint, type-check, tests with coverage, build, and a CLI smoke test.
- [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml): on every push to `main`:
  build and publish `dist/` to GitHub Pages.
  One-time setup: repository **Settings → Pages → Source: GitHub Actions**.

## Project structure

```
src/compiler/     the compiler: pure TypeScript, zero runtime dependencies
  lexer/          Phase 1    parser/   Phase 2 (+ trace, recovery)
  ast/            Phase 3    symbolTable/  Phase 4
  semantic/       Phase 5    codegen/  Phase 6
  diagnostics/    error codes, messages, explanations
  pipeline.ts     runs the phases in order -> CompilationResult
  report.ts       text report shared by the CLI and the golden tests
src/components/   React UI (displays CompilationResult, no compiler logic)
src/samples/      sample list for the UI (sources come from tests/programs/)
tests/unit/       Vitest tests
tests/programs/   .mini programs with golden expected output
examples/         example programs for the CLI
cli/              command-line driver and golden-file updater
docs/             design documents, viva guide, report outline
```

## Documentation

| Document | Contents |
|---|---|
| [architecture.md](docs/architecture.md) | data flow, modules, design decisions |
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
