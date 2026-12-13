/**
 * Language modes: compile(source, language) and the language metadata.
 * The mini mode must behave exactly as compile(source) always did.
 */
import { describe, expect, it } from "vitest";
import {
  compile,
  formatReport,
  isLanguage,
  LANGUAGE_INFO,
  LANGUAGES,
  languageForPath,
} from "../../src/compiler/index";

const sample = "int a = 1;\nwhile (a < 3) { a = a + 1; }\nprint a;";

describe("compile(source, language)", () => {
  it("defaults to mini and records the language", () => {
    expect(compile(sample).language).toBe("mini");
  });

  it('"mini" gives the same report as the default', () => {
    expect(formatReport(compile(sample, "mini"))).toBe(formatReport(compile(sample)));
  });

  it.each(["c", "cpp", "java"] as const)("%s mode compiles the shared core", (language) => {
    const body = "int a = 1; for (int i = 0; i < 3; i++) a += i;";
    const source =
      language === "java"
        ? `public class Main { public static void main(String[] args) { ${body} } }`
        : `int main() { ${body} return 0; }`;
    const result = compile(source, language);
    expect(result.language).toBe(language);
    expect(result.syntaxErrors).toEqual([]);
    expect(result.semanticErrors).toEqual([]);
    expect(result.tac).not.toBeNull();
  });
});

describe("language metadata", () => {
  it("lists four modes with a file name each", () => {
    expect(LANGUAGES).toEqual(["mini", "c", "cpp", "java"]);
    expect(LANGUAGES.map((language) => LANGUAGE_INFO[language].fileName)).toEqual([
      "program.mini",
      "main.c",
      "main.cpp",
      "Main.java",
    ]);
  });

  it("isLanguage accepts only known modes", () => {
    expect(isLanguage("cpp")).toBe(true);
    expect(isLanguage("python")).toBe(false);
  });

  it("languageForPath picks the mode from the extension", () => {
    expect(languageForPath("tests/a.mini")).toBe("mini");
    expect(languageForPath("x/main.C")).toBe("c");
    expect(languageForPath("main.cc")).toBe("cpp");
    expect(languageForPath("Main.java")).toBe("java");
    expect(languageForPath("notes.txt")).toBeNull();
  });
});
