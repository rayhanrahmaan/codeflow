# Architecture

This document explains how the project is organized and why. The phase-by-phase details are in
the other design documents ([lexer](lexer-dfa.md), [grammar](grammar.md),
[type rules](type-rules.md), [TAC](tac-spec.md)).

## 1. Overview

```mermaid
flowchart LR
    SRC[source text] --> LEX[1 Lexer<br/>tokenize]
    LEX -->|tokens| PAR[2 Parser<br/>parse]
    PAR -->|AST + trace| SEM[4+5 Semantic analyzer<br/>analyze]
    SEM -->|symbol table, types| GATE{0 errors?}
    GATE -->|yes| TAC[6 TAC generator]
    GATE -->|no| SKIP[TAC skipped + reason]
    LEX & PAR & SEM -.->|Diagnostic[]| RES[(CompilationResult)]
    TAC --> RES
    SKIP --> RES
    RES --> UI[React dashboard]
    RES --> CLI[CLI report]
```

There are three layers, and dependencies only point downwards:

| Layer | Folder | Depends on | Role |
|---|---|---|---|
| Compiler | `src/compiler/` | nothing (pure TypeScript) | all compiler logic |
| Front ends | `src/components/`, `cli/` | the compiler | display a `CompilationResult` |
| Tests | `tests/` | compiler, UI | prove behavior, golden outputs |

## 2. The compiler (`src/compiler/`)

**Zero runtime dependencies.** The compiler imports only its own files. This is enforced twice:
`tsconfig.compiler.json` compiles it with no DOM or Node types, and `tests/unit/purity.test.ts`
fails if any file imports something outside `src/compiler/`.

**Single entry point.** `compile(source)` in `pipeline.ts` runs the phases and returns one
`CompilationResult`:

| Field | Produced by |
|---|---|
| `tokens`, `lexicalErrors` | Lexer |
| `ast`, `syntaxErrors`, `parseTrace` | Parser |
| `symbolTable` (snapshot of every scope) | Semantic analyzer |
| `semanticErrors`, `semanticWarnings`, `checklist` | Semantic analyzer |
| `tac` or `tacSkippedReason` | TAC generator |
| `phaseStatus`, `timingsMs` | pipeline |

**Pipeline policy.**

- Lexer, parser and semantic analyzer **always run**, even after errors, so the user sees all
  problems in one compile.
- TAC is generated **only when there are zero errors** (warnings are allowed). Otherwise
  `tacSkippedReason` says why, e.g. "TAC generation skipped because earlier phases reported
  1 error (1 semantic)".

**Errors are data, not exceptions.** Every phase returns a list of `Diagnostic` objects
(`phase`, `severity`, `code`, `message`, `line`, `column`). One formatter produces the manual's
format: `[Line 7:5] Semantic Error SEM001: Undeclared variable 'z'`. The parser uses a private
exception only internally, to unwind to the nearest statement list during recovery.

### Module map

| Module | Key exports | Notes |
|---|---|---|
| `lexer/` | `tokenize` | DFA as `switch` on the current character; `peek`/`advance`/`match`; keywords looked up in a `Map` after an identifier is scanned. No regular expressions. |
| `parser/` | `parse` | one function per grammar rule; `ParserState` helpers; `synchronize` for panic-mode recovery; parse trace capped at 5000 entries |
| `ast/` | `AstNode`, `printAst`, `astToDot`, `astToTree` | the AST is a discriminated union on `kind`; all walkers use `switch` |
| `symbolTable/` | `SymbolTable`, `snapshot` | scope stack for lookups plus a history of all scopes, so closed scopes can still be shown and SEM003 can be told apart from SEM001 |
| `semantic/` | `analyze`, `buildChecklist` | one pass over the AST; an internal `"error"` type stops cascades |
| `codegen/` | `generateTac`, `printTac` | post-order expressions; labels for `if`/`while`; shadowed names renamed `x_<scopeId>` |
| `diagnostics/` | `Diagnostic`, error codes, explanations | every code in one catalogue |
| `report.ts` | `formatReport` | text report shared by the CLI and the golden tests |

## 3. The user interface (`src/`)

Rule: **no compiler logic in UI components.** Components only read a `CompilationResult`.

```
App.tsx                    state: source, result, active tab, highlighted line, theme
├── Header                 sample select, Compile, auto-compile, Reset, theme switch
├── pipeline/PipelineBar   six PhaseCards + Walkthrough (useWalkthrough)
├── layout/SplitPane       resizable: CodeEditor | PhaseTabs
│   ├── editor/CodeEditor  CodeMirror 6 used only as a text box
│   └── PhaseTabs          ui/Tabs + one panel per phase (components/phases/)
└── layout/ConsoleDrawer   all diagnostics
```

- **Compile flow.** Typing updates `source`. With auto-compile on, `compile(source)` runs
  300 ms after the last keystroke. A full compile of the samples takes a few milliseconds.
- **Highlighting uses our lexer.** A CodeMirror `ViewPlugin` calls `tokenize()` on the
  document and colors each token by its category. No CodeMirror language mode is used.
- **Cross-highlighting.** Every panel row calls `onHoverLine(line)` and `onJumpTo(line, col)`.
  `App` passes the line to the editor, which shows it with a line decoration.
- **Design system.** `src/components/ui/` holds small typed primitives (Button, Select, Tabs,
  Toast, …). Colors are CSS variables in `src/index.css`; the light theme overrides them under
  `:root[data-theme="light"]`.
- **Samples.** `src/samples/` loads `tests/programs/*.mini` with `import.meta.glob`, so the UI
  shows exactly the programs that the golden tests check.

## 4. Testing strategy

| Kind | Where | What it proves |
|---|---|---|
| Unit tests | `tests/unit/<phase>.test.ts` | each phase in isolation, incl. every error code |
| Golden tests | `tests/programs/*.mini` + `.expected.txt` | the full report of 19 programs never changes by accident |
| Purity test | `tests/unit/purity.test.ts` | the compiler imports no libraries |
| UI tests | `ui`, `panels`, `appRender` tests | panels render every sample (server-side rendering) |
| Coverage | `npm run coverage` | ≥ 90% enforced in CI; about 99% today |

## 5. Key design decisions

| Decision | Reason |
|---|---|
| TypeScript in the browser, no backend | one language, instant feedback, free hosting on GitHub Pages |
| Hand-written lexer and parser | lab requirement; also makes every step explainable in the viva |
| Recursive descent over table-driven LL(1) | one readable function per rule; the grammar is LL(1) after removing left recursion |
| Diagnostics as values | many errors per compile; the same data feeds the UI and the CLI |
| `"error"` type in semantic analysis | one mistake produces one message, not a cascade |
| TAC only on zero errors | TAC of an invalid program would be meaningless |
| Golden files from the CLI report | one text format covers all phases and is easy to review in git |
| CodeMirror only as a text box | a robust editor without letting a library do lexing or parsing |
