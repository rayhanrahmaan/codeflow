# Architecture

This document explains how CodeFlow is organized and why. The phase-by-phase details are in
the other design documents ([lexer](lexer-dfa.md), [grammar](grammar.md),
[type rules](type-rules.md), [TAC](tac-spec.md)); the C, C++ and Java subsets and the runtime are
in [language-support.md](language-support.md).

## 1. Overview

```mermaid
flowchart LR
    SRC[source text + language] --> LEX[1 Lexer<br/>tokenize]
    RULES[[LanguageRules]] -.-> LEX & PAR & SEM & TAC
    LEX -->|tokens| PAR[2 Parser<br/>parse]
    PAR -->|AST + trace| SEM[4+5 Semantic analyzer<br/>analyze]
    SEM -->|symbol table, types| GATE{0 errors?}
    GATE -->|yes| TAC[6 TAC generator]
    GATE -->|no| SKIP[TAC skipped + reason]
    TAC -->|run: true| VM[TAC interpreter<br/>runTac]
    LEX & PAR & SEM -.->|Diagnostic[]| RES[(CompilationResult)]
    TAC --> RES
    SKIP --> RES
    VM -->|stdout, runtime errors, steps| RES
    RES --> UI[React dashboard]
    RES --> CLI[CLI report]
```

There are three layers, and dependencies only point downwards:

| Layer      | Folder                                    | Depends on                | Role                           |
| ---------- | ----------------------------------------- | ------------------------- | ------------------------------ |
| Compiler   | `src/compiler/`                           | nothing (pure TypeScript) | all compiler and runtime logic |
| Front ends | `src/components/`, `src/samples/`, `cli/` | the compiler              | display a `CompilationResult`  |
| Tests      | `tests/`                                  | compiler, UI              | prove behavior, golden outputs |

## 2. The compiler (`src/compiler/`)

**Zero runtime dependencies.** The compiler imports only its own files. This is enforced twice:
`tsconfig.compiler.json` compiles it with no DOM or Node types, and `tests/unit/purity.test.ts`
fails if any file imports something outside `src/compiler/`.

**Single entry point.** `compile(source, language, options)` in `pipeline.ts` runs the phases and
returns one `CompilationResult`. `language` is `"mini"` (the default, so old callers are
unchanged), `"c"`, `"cpp"` or `"java"`. With `{ run: true, stdin }` it also runs the program.

| Field                                                | Produced by       |
| ---------------------------------------------------- | ----------------- |
| `language`, `source`                                 | the caller        |
| `tokens`, `lexicalErrors`                            | Lexer             |
| `ast`, `syntaxErrors`, `parseTrace`                  | Parser            |
| `symbolTable` (snapshot of every scope), `functions` | Semantic analyzer |
| `semanticErrors`, `semanticWarnings`, `checklist`    | Semantic analyzer |
| `tac` and `tacVariableTypes`, or `tacSkippedReason`  | TAC generator     |
| `phaseStatus`, `timingsMs`                           | pipeline          |
| `run` (`stdout`, `errors`, `steps`), only when asked | TAC interpreter   |

**Pipeline policy.**

- Lexer, parser and semantic analyzer **always run**, even after errors, so the user sees all
  problems in one compile.
- TAC is generated **only when there are zero errors** (warnings are allowed). Otherwise
  `tacSkippedReason` says why, e.g. "TAC generation skipped because earlier phases reported
  1 error (1 semantic)".
- A program is **run only if it has TAC**. Otherwise `run` holds one error: "Program not run: fix
  the compile errors first".

**Errors are data, not exceptions.** Every phase returns a list of `Diagnostic` objects
(`phase`, `severity`, `code`, `message`, `line`, `column`). One formatter produces the manual's
format: `[Line 7:5] Semantic Error SEM001: Undeclared variable 'z'`. The parser uses a private
exception only internally, to unwind to the nearest statement list during recovery.

### 2.1 One compiler, four language modes

The four modes share **one** lexer, parser, semantic analyzer, TAC generator and VM, and they
produce the **same AST and TAC node types**. What differs is stated once, in `language.ts`, as a
`LanguageRules` record per mode. Phases read the flags; they do not test the language name.

| Rule                                                                            | mini       | C                      | C++          | Java                     |
| ------------------------------------------------------------------------------- | ---------- | ---------------------- | ------------ | ------------------------ |
| `extendedSyntax` (`for`, `do`, `++`, `+=`, `char`, `double`, functions, arrays) | no         | yes                    | yes          | yes                      |
| `topLevel`                                                                      | statements | functions              | functions    | class                    |
| `requiresMain` / `mainReturnType`                                               | no         | `int`                  | `int`        | `void`                   |
| `cStyleTypes` (numbers as conditions, narrowing is a warning)                   | no         | yes                    | yes          | no                       |
| `io`                                                                            | `print`    | `printf`/`scanf`       | `cout`/`cin` | `System.out` / `Scanner` |
| `allowedHeaders`                                                                | none       | `stdio.h`, `stdbool.h` | `iostream`   | none (imports instead)   |
| `stdNamespace` (`using namespace std;` or `std::`)                              | no         | no                     | yes          | no                       |
| `floatModulo` (`%` on doubles)                                                  | no         | no                     | no           | yes                      |

- **Mini is frozen.** Its keyword table, grammar and output are exactly those of the lab
  manual; every mini golden file is unchanged since before the language modes existed.
- **Keywords per mode.** `KEYWORDS_BY_LANGUAGE` gives each mode its reserved words, so `for` is
  an identifier in mini. Words that only some constructs need (`class`, `static`, `using`,
  `namespace`, `import`, ...) stay `IDENTIFIER` tokens and the parser recognizes them by
  spelling. `CONTEXTUAL_KEYWORDS` lists them for display only (editor colors).
- **Language-specific syntax lives in small parser files** that build shared nodes:
  `ioParser.ts` + `formatString.ts` (C `printf`/`scanf`), `streamParser.ts` (C++ `cout`/`cin`),
  `javaParser.ts` (imports, `class Main`, methods, `System.out`, `Scanner`, `final`). For
  example `cout << a << endl;` and `System.out.println(a);` both become an `Output` node.
- **Honest scope.** `unsupported.ts` holds a table per mode of features outside the subset.
  Each gives **UNS001** "... is not supported in this compiler (C++ mode)" and the parser skips
  the construct, so one unsupported feature does not cause a cascade of syntax errors.

### 2.2 The TAC interpreter (`vm/`)

The VM runs the TAC instruction list directly: it builds a label table, then executes one
instruction at a time with a call stack of frames. It uses no `eval` and no `Function`.

- `values.ts`: storing a value converts it to the variable's declared type (`int` wraps to
  32 bits, `char` is a code, `bool` is `true`/`false`).
- `operations.ts`: arithmetic and comparisons with C/Java semantics (integer `/` truncates,
  `%` keeps the sign of the left side).
- `input.ts`: reads whitespace-separated values from the stdin string.
- `format.ts`: output in the style of each language (`printf` conversions, C++'s default
  `cout` format, Java's `Double.toString`).
- Limits: at most 1,000,000 instructions and 10,000 nested calls, so an infinite loop or runaway
  recursion stops with a runtime error instead of freezing the page.

### 2.3 Module map

| Module         | Key exports                                                | Notes                                                                                                                                                            |
| -------------- | ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `language.ts`  | `Language`, `LANGUAGES`, `LANGUAGE_INFO`, `LANGUAGE_RULES` | display names, file names, extensions and the rules table                                                                                                        |
| `lexer/`       | `tokenize`, `KEYWORDS_BY_LANGUAGE`, `isContextualKeyword`  | DFA as `switch` on the current character; `peek`/`advance`/`match`; keywords looked up in a `Map` after an identifier is scanned. No regular expressions.        |
| `parser/`      | `parse`                                                    | one function per grammar rule; `ParserState` helpers; `synchronize` for panic-mode recovery; per-language files listed above; parse trace capped at 5000 entries |
| `ast/`         | `AstNode`, `printAst`, `astToDot`, `astToTree`             | the AST is a discriminated union on `kind`; all walkers use `switch`                                                                                             |
| `symbolTable/` | `SymbolTable`, `snapshot`, function table                  | scope stack for lookups plus a history of all scopes, so closed scopes can still be shown and SEM003 can be told apart from SEM001                               |
| `semantic/`    | `analyze`, `buildChecklist`                                | one pass over the AST; an internal `"error"` type stops cascades; `controlFlow.ts` (missing `return`), `formatRules.ts` (printf/scanf types)                     |
| `codegen/`     | `generateTac`, `printTac`                                  | post-order expressions; labels for `if`/`while`/`for`; `func` blocks, `param`/`call`, arrays, `read`, formatted `print`; shadowed names renamed `x_<scopeId>`    |
| `vm/`          | `runTac`, `formatRuntimeError`                             | see 2.2                                                                                                                                                          |
| `diagnostics/` | `Diagnostic`, error codes, explanations                    | every code in one catalogue                                                                                                                                      |
| `report.ts`    | `formatReport`, `formatFullReport`                         | text report shared by the CLI and the golden tests                                                                                                               |

## 3. The user interface (`src/`)

Rule: **no compiler logic in UI components.** Components only read a `CompilationResult`.

```
App.tsx                      state: language, source, result, stdin, last run, tab, theme
├── Header                   LanguageSwitch, sample select, Compile, auto-compile, Reset, theme
├── pipeline/PipelineBar     six PhaseCards + Walkthrough (useWalkthrough)
├── layout/SplitPane         resizable
│   ├── editor/CodeEditor    CodeMirror 6 used only as a text box
│   ├── RunPanel             stdin box, Run, Output (stdout, runtime error, steps)
│   └── PhaseTabs            ui/Tabs + one panel per phase (components/phases/)
└── layout/ConsoleDrawer     all diagnostics
```

- **Language switch.** A radio group of four pills. Choosing a mode loads that mode's first
  sample; the editor's file name (`main.c`, `Main.java`, ...) and highlighting follow.
- **Compile flow.** Typing updates `source`. With auto-compile on, `compile(source, language)`
  runs 300 ms after the last keystroke. A full compile of the samples takes a few milliseconds.
- **Run flow.** Run (or `Ctrl+Shift+Enter`) calls `compile(source, language, { run: true,
stdin })`. The Output panel shows `run.stdout`, any runtime error with its line, and the step
  count; a badge appears when the source or input changed since that run.
- **Highlighting uses our lexer.** A CodeMirror `ViewPlugin` calls `tokenize(text, language)` on
  the document and colors each token by its category. No CodeMirror language mode is used.
- **Cross-highlighting.** Every panel row calls `onHoverLine(line)` and `onJumpTo(line, col)`.
  `App` passes the line to the editor, which shows it with a line decoration.
- **Design system.** `src/components/ui/` holds small typed primitives (Button, Select, Tabs,
  Toast, …). Colors are CSS variables in `src/index.css`; the light theme overrides them under
  `:root[data-theme="light"]`.
- **Samples.** `src/samples/` loads `tests/programs/*.mini` and `tests/programs/{c,cpp,java}/`
  with `import.meta.glob`, so the UI shows exactly the programs that the golden tests check. A
  program's `.stdin.txt` becomes its default input.

## 4. Testing strategy

| Kind         | Where                                                           | What it proves                                                                                    |
| ------------ | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Unit tests   | `tests/unit/<phase>.test.ts`                                    | each phase in isolation, incl. every error code                                                   |
| Mode tests   | `cMode`, `cppMode`, `javaMode`, `functions`, `core`, `language` | each language subset, its checks and its UNS001 messages                                          |
| VM tests     | `vm.test.ts`                                                    | runtime semantics, output formats, input and runtime errors                                       |
| Golden tests | `tests/programs/*.mini` and `{c,cpp,java}/` + `.expected.txt`   | the full report of 19 mini and 27 C-family programs (with their output) never changes by accident |
| Purity test  | `tests/unit/purity.test.ts`                                     | the compiler imports no libraries                                                                 |
| UI tests     | `ui`, `panels`, `appRender`, `uiLanguages` tests                | panels render every sample, samples run to their golden output (server-side rendering)            |
| Coverage     | `npm run coverage`                                              | ≥ 90% enforced in CI; about 99% today                                                             |

## 5. Key design decisions

| Decision                                                 | Reason                                                                                        |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| TypeScript in the browser, no backend                    | one language, instant feedback, free hosting on GitHub Pages                                  |
| Hand-written lexer and parser                            | lab requirement; also makes every step explainable in the viva                                |
| Recursive descent over table-driven LL(1)                | one readable function per rule; the grammar is LL(1) after removing left recursion            |
| One AST and one TAC for every language                   | the semantic analyzer, TAC generator, VM and every UI panel work for all modes without copies |
| `LanguageRules` flags instead of `if (language === ...)` | each difference is stated once and is easy to find and explain                                |
| Subsets with UNS001, not full languages                  | honest scope: a clear "not supported" beats a wrong answer                                    |
| Run TAC on our own VM                                    | shows that the TAC is correct; no external compiler or execution service                      |
| Step and call-depth limits                               | an infinite loop cannot freeze the browser tab                                                |
| Diagnostics as values                                    | many errors per compile; the same data feeds the UI and the CLI                               |
| `"error"` type in semantic analysis                      | one mistake produces one message, not a cascade                                               |
| TAC only on zero errors                                  | TAC of an invalid program would be meaningless                                                |
| Golden files from the CLI report                         | one text format covers all phases and is easy to review in git                                |
| CodeMirror only as a text box                            | a robust editor without letting a library do lexing or parsing                                |
