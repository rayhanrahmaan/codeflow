# Mini Compiler & Phase Visualizer

A web-based, interactive compiler front-end for a small fixed teaching language, built for the
**Compiler Construction Lab, Metropolitan University, Bangladesh**.

The six phases are hand-written in TypeScript. No Flex, Bison, ANTLR or other parser
generators are used:

1. **Lexer**: hand-written DFA scanner
2. **Parser**: recursive descent with panic-mode error recovery
3. **AST**: abstract syntax tree (text, interactive tree, Graphviz DOT)
4. **Symbol Table**: nested scopes with full scope history
5. **Semantic Analyzer**: type and scope checking with line-numbered diagnostics
6. **TAC Generator**: three-address code with temporaries and labels

Each phase is shown in a React dashboard. The compiler runs fully in the browser. There is no
backend.

> 🚧 Work in progress. This README is completed in STEP 10.

## Prerequisites

- Node.js 20 or newer
- npm

## Commands

```bash
npm install        # install dependencies
npm run dev        # start the dev server (http://localhost:5173)
npm test           # run the unit tests once
npm run test:watch # re-run tests on file changes
npm run coverage   # tests + coverage report for src/compiler/
npm run lint       # ESLint
npm run build      # type-check and build the static site into dist/
npm run compile -- examples/sample.mini   # compile one file in the terminal (exit 1 on errors)
npm run golden     # regenerate tests/programs/*.expected.txt after an intended change
make               # install + test + build (also: make test, make dev, make run FILE=...)
```

## Project structure

```
docs/            design documents (grammar, lexer DFA, type rules, TAC spec, viva guide)
src/compiler/    the compiler: pure TypeScript, zero runtime dependencies
src/components/  React UI (renders results only, no compiler logic)
src/samples/     sample programs for the UI
tests/unit/      Vitest unit tests
tests/programs/  .mini test programs with golden expected output
examples/        example .mini programs
cli/             command-line driver
```

## Team

| Name | ID | Role |
|------|----|------|
| Rayhan Rahman | _TBD_ | Author |
