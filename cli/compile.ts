/**
 * Command-line driver: `npm run compile -- path/to/file.mini`
 *
 * Placeholder for STEP 0. In STEP 7 this prints every phase (tokens, syntax
 * errors, AST, symbol table, semantic diagnostics, TAC) to the terminal.
 */
import { COMPILER_PHASES } from "../src/compiler/index";

console.log(`Compiler phases: ${COMPILER_PHASES.join(" -> ")}`);
console.log("The CLI is implemented in STEP 7.");
