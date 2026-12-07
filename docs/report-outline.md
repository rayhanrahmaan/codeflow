# Lab Report Outline

A suggested structure for the written report. Each section lists what to write and where the
material already exists in this repository, so the report can be assembled quickly and stays
consistent with the code. Target length: about 15–25 pages including figures.

## Front matter

- Title page: project title, course (Compiler Construction Lab), Metropolitan University,
  team members with IDs, instructor, submission date.
- Abstract (150–200 words): what was built, the six phases, hand-written techniques, the web
  visualizer, test results.
- Table of contents, list of figures and tables.

## 1. Introduction

- Purpose of a compiler front-end; why visualizing the phases helps learning.
- Objectives of the project (from the lab manual).
- Constraints: fixed language, no lexer/parser generators, hand-written phases.
- Contributions in one bullet list.

## 2. The source language

- Data types, statements, operators, comments (README "The language").
- The full EBNF grammar ([grammar.md](grammar.md) section 1).
- Precedence and associativity table ([grammar.md](grammar.md) section 3).

## 3. System architecture

- Pipeline diagram and the `CompilationResult` ([architecture.md](architecture.md) sections 1–2).
- Three layers: compiler, front ends (web UI, CLI), tests.
- Technology choices and reasons ([architecture.md](architecture.md) section 5).

## 4. Design and implementation of each phase

For every phase: input and output, algorithm, data structures, error handling, one worked
example, and a screenshot of its panel.

| Section | Phase | Material |
|---|---|---|
| 4.1 | Lexical analysis | token table, DFA states and diagram, maximal munch, lexical errors ([lexer-dfa.md](lexer-dfa.md)) |
| 4.2 | Syntax analysis | recursive descent, left-recursion removal, FIRST sets, dangling else, panic-mode recovery, parse trace ([grammar.md](grammar.md)) |
| 4.3 | Abstract syntax tree | node kinds, tree for the manual sample, DOT export (`ast.dot` rendered with Graphviz) |
| 4.4 | Symbol table | scope stack, entry fields, scope history, SEM001 vs SEM003 ([type-rules.md](type-rules.md) section 4) |
| 4.5 | Semantic analysis | expression typing table, assignment compatibility, `"error"` type ([type-rules.md](type-rules.md)) |
| 4.6 | Intermediate code (TAC) | instruction set, translation schemes, temporaries and labels, shadowed names ([tac-spec.md](tac-spec.md)) |

## 5. Error handling

- One `Diagnostic` format for all phases: `[Line L:C] <Phase> <Severity> CODE: message`.
- Table of all error and warning codes (LEX001–005, SYN001–007, SEM001–007, SEMW01–03).
- How cascades are prevented in each phase (ERROR tokens, panic mode, `"error"` type).
- Example: `examples/errors_demo.mini` with its four diagnostics.

## 6. The visualizer (user interface)

- Screenshot of the full dashboard (dark and light theme).
- Editor highlighting driven by our own lexer; cross-highlighting between panels and source.
- Pipeline bar and walkthrough; one screenshot per phase panel.
- Usability: keyboard shortcuts, accessibility (contrast, focus rings, reduced motion).

## 7. Testing and results

- Test strategy table ([architecture.md](architecture.md) section 4).
- Golden tests: list the 19 programs in `tests/programs/` and what each checks.
- Results: number of tests passing, coverage summary (`npm run coverage`).
- Manual test cases from the lab manual (Section 4.6 and 5.5) with expected vs. actual output.

## 8. Discussion

- Limitations: fixed language, no code generation to machine code, no optimization.
- Problems met and how they were solved (for example the missing-`;` cascade, column counting
  with emoji, shadowed names in TAC).
- Future work: optimization passes on TAC, a TAC interpreter, target code generation.

## 9. Conclusion

- Summary of what was achieved against each objective.

## References

- Aho, Lam, Sethi, Ullman: *Compilers: Principles, Techniques, and Tools* (2nd ed.).
- Lab manual, Compiler Construction Lab, Metropolitan University.
- Documentation of the tools used: TypeScript, React, Vite, Vitest, CodeMirror 6.

## Appendices

- A: Full grammar and FIRST sets.
- B: CLI output for the manual sample (`npm run compile -- tests/programs/valid_manual_sample.mini`).
- C: How to build and run (README "Getting started" and "Commands").
- D: Individual contribution of each team member (from the git history).
