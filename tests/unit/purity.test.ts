/**
 * Purity test (Hard Constraint #3).
 *
 * Every file in src/compiler/ must be pure TypeScript with ZERO runtime
 * dependencies: it may only import other files that also live inside
 * src/compiler/. No React, no DOM helpers, no Node modules ("fs", "node:path"),
 * no npm packages. This keeps the compiler runnable in the browser, in Vitest,
 * and in the Node CLI without changes.
 *
 * How it works: read every .ts file under src/compiler/, pull out each module
 * specifier it imports or re-exports, resolve it to an absolute path, and fail
 * if that path is outside src/compiler/ (or is a bare package name).
 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const compilerRoot = join(projectRoot, "src", "compiler");

/** Recursively lists every .ts file under a directory. */
function listTypeScriptFiles(directory: string): string[] {
  const files: string[] = [];
  for (const name of readdirSync(directory)) {
    const fullPath = join(directory, name);
    if (statSync(fullPath).isDirectory()) {
      files.push(...listTypeScriptFiles(fullPath));
    } else if (fullPath.endsWith(".ts")) {
      files.push(fullPath);
    }
  }
  return files;
}

/**
 * Returns every module specifier in a source file, covering:
 *   import x from "m";   import "m";   import type { T } from "m";
 *   export { x } from "m";   export * from "m";
 *   import("m")   require("m")
 */
function findModuleSpecifiers(sourceText: string): string[] {
  const patterns = [
    /\b(?:import|export)\b[^;'"]*?\bfrom\s*["']([^"']+)["']/g,
    /\bimport\s*["']([^"']+)["']/g,
    /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
    /\brequire\s*\(\s*["']([^"']+)["']\s*\)/g,
  ];
  const specifiers: string[] = [];
  for (const pattern of patterns) {
    for (const match of sourceText.matchAll(pattern)) {
      specifiers.push(match[1]);
    }
  }
  return specifiers;
}

/** True if `specifier`, imported from `importingFile`, stays inside src/compiler/. */
function staysInsideCompiler(importingFile: string, specifier: string): boolean {
  const isRelative = specifier.startsWith("./") || specifier.startsWith("../");
  if (!isRelative) {
    return false; // bare package name ("react", "fs", "node:path", ...)
  }
  const target = resolve(dirname(importingFile), specifier);
  return target === compilerRoot || target.startsWith(compilerRoot + sep);
}

describe("src/compiler purity", () => {
  it("the import scanner catches forbidden imports (self-check)", () => {
    const fakeFile = join(compilerRoot, "lexer", "lexer.ts");
    const sample = [
      'import React from "react";',
      'import { readFileSync } from "node:fs";',
      'import type { Thing } from "../../components/Thing";',
      'export * from "./tokenTypes";',
      'const lazy = import("lodash");',
    ].join("\n");

    const specifiers = findModuleSpecifiers(sample);
    expect(specifiers).toEqual(
      expect.arrayContaining([
        "react",
        "node:fs",
        "../../components/Thing",
        "./tokenTypes",
        "lodash",
      ]),
    );

    const forbidden = specifiers.filter((s) => !staysInsideCompiler(fakeFile, s));
    expect(forbidden.sort()).toEqual(["../../components/Thing", "lodash", "node:fs", "react"]);
  });

  it("no file in src/compiler/ imports from outside src/compiler/", () => {
    const files = listTypeScriptFiles(compilerRoot);
    expect(files.length).toBeGreaterThan(0);

    const violations: string[] = [];
    for (const file of files) {
      const sourceText = readFileSync(file, "utf8");
      for (const specifier of findModuleSpecifiers(sourceText)) {
        if (!staysInsideCompiler(file, specifier)) {
          violations.push(`${relative(projectRoot, file)} imports "${specifier}"`);
        }
      }
    }
    expect(violations).toEqual([]);
  });
});
