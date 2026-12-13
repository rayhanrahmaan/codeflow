/**
 * Stage 8 UI tests: the language switch, per-language samples, Run with the
 * stdin box, the Output panel, and highlighting with each mode's lexer.
 * (Server-side rendering in Node; no browser is needed.)
 */
import { describe, expect, it } from "vitest";
import { createElement, type FunctionComponent } from "react";
import { renderToString } from "react-dom/server";
import { readFileSync } from "node:fs";
import { Text } from "@codemirror/state";
import {
  compile,
  CONTEXTUAL_KEYWORDS,
  isContextualKeyword,
  LANGUAGES,
  tokenize,
  UNS_UNSUPPORTED_FEATURE,
  type CompilationResult,
  type Language,
  type RunResult,
} from "../../src/compiler";
import App from "../../src/App";
import {
  ALL_SAMPLE_GROUPS,
  DEFAULT_SAMPLE,
  findSample,
  firstSample,
  LANGUAGE_SAMPLES,
  SAMPLES,
  type ExpectedOutcome,
  type SampleProgram,
} from "../../src/samples";
import { buildTokenDecorations } from "../../src/components/editor/miniLanguage";
import LanguageSwitch from "../../src/components/LanguageSwitch";
import RunPanel from "../../src/components/RunPanel";
import type { SourceLinkProps } from "../../src/components/uiTypes";
import AstPanel from "../../src/components/phases/AstPanel";
import LexerPanel from "../../src/components/phases/LexerPanel";
import ParserPanel from "../../src/components/phases/ParserPanel";
import SemanticPanel from "../../src/components/phases/SemanticPanel";
import SymbolTablePanel from "../../src/components/phases/SymbolTablePanel";
import TacPanel from "../../src/components/phases/TacPanel";

const FAMILY: readonly Language[] = ["c", "cpp", "java"];

/** Folder and extension of each C-family mode under tests/programs/. */
const FILES: Record<string, string> = { c: "c/%.c", cpp: "cpp/%.cpp", java: "java/%.java" };

/** HTML with tags removed and entities decoded, for easy matching. */
function textOf(html: string): string {
  return html
    .replace(/<!-- -->/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

/** The phase the sample fails in first ("valid" if none), like the selector groups. */
function outcomeOf(result: CompilationResult): ExpectedOutcome {
  if (result.lexicalErrors.length > 0) return "lexical";
  if (result.syntaxErrors.some((d) => d.code === UNS_UNSUPPORTED_FEATURE)) return "unsupported";
  if (result.syntaxErrors.length > 0) return "syntax";
  if (result.semanticErrors.length > 0) return "semantic";
  return "valid";
}

/** The "Program Output" section of a golden .expected.txt file. */
function goldenOutput(language: Language, id: string): string {
  const path = `tests/programs/${FILES[language].replace("%", id)}`.replace(/\.\w+$/, "");
  const golden = readFileSync(`${path}.expected.txt`, "utf8").replace(/\r\n/g, "\n");
  const marker = " Program Output\n";
  const start = golden.indexOf(marker);
  if (start < 0) return "";
  const body = golden.slice(golden.indexOf("\n", start + marker.length) + 1);
  // The golden report ends with "Finished normally after N instruction(s)."
  return body.replace(/\s*Finished normally after \d+ instruction\(s\)\.\s*$/, "");
}

describe("per-language samples", () => {
  it("mini keeps its original list; every mode has samples", () => {
    expect(LANGUAGE_SAMPLES.mini).toBe(SAMPLES);
    expect(firstSample("mini")).toBe(DEFAULT_SAMPLE);
    for (const sample of SAMPLES) {
      expect(sample.language).toBe("mini");
      expect(sample.stdin).toBe("");
    }
  });

  it.each(FAMILY)("%s has hello, factorial, array sum, nested loops, input and errors", (mode) => {
    const ids = LANGUAGE_SAMPLES[mode].map((s) => s.id);
    for (const id of [
      "valid_hello",
      "valid_factorial",
      "valid_array_sum",
      "valid_nested_loops",
      "valid_input_sum",
      "syn_missing_semicolon",
      "uns_unsupported_features",
    ]) {
      expect(ids, `${mode}: ${id}`).toContain(id);
    }
    expect(ids.some((id) => id.startsWith("sem_"))).toBe(true);
    expect(firstSample(mode).id).toBe("valid_hello");
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("every sample has a title, a description, Unix line endings and its own mode", () => {
    for (const mode of LANGUAGES) {
      for (const sample of LANGUAGE_SAMPLES[mode]) {
        expect(sample.title.length, sample.id).toBeGreaterThan(0);
        expect(sample.description.length, sample.id).toBeGreaterThan(0);
        expect(sample.source).not.toContain("\r");
        expect(sample.stdin).not.toContain("\r");
        expect(sample.language).toBe(mode);
      }
    }
  });

  it("input programs bring their .stdin.txt as the default input", () => {
    for (const mode of FAMILY) {
      expect(findSample("valid_input_sum", mode)?.stdin).toBe("12 30");
      expect(findSample("valid_hello", mode)?.stdin).toBe("");
    }
    expect(findSample("valid_hello")).toBeUndefined(); // mini by default
  });

  it("each sample's group matches what compile() reports in its mode", () => {
    const groups = new Set(ALL_SAMPLE_GROUPS.map((g) => g.outcome));
    for (const mode of FAMILY) {
      for (const sample of LANGUAGE_SAMPLES[mode]) {
        expect(groups.has(sample.expectedOutcome)).toBe(true);
        expect(outcomeOf(compile(sample.source, mode)), `${mode}/${sample.id}`).toBe(
          sample.expectedOutcome,
        );
      }
    }
  });

  it("Run on every valid sample prints exactly the golden Program Output", () => {
    for (const mode of FAMILY) {
      for (const sample of LANGUAGE_SAMPLES[mode].filter((s) => s.expectedOutcome === "valid")) {
        const { run } = compile(sample.source, mode, { run: true, stdin: sample.stdin });
        expect(run?.errors, `${mode}/${sample.id}`).toEqual([]);
        expect(run?.stdout.trimEnd(), `${mode}/${sample.id}`).toBe(goldenOutput(mode, sample.id));
      }
    }
  });
});

describe("phase panels render every C-family sample", () => {
  type PanelProps = SourceLinkProps & { result: CompilationResult };
  const PANELS: FunctionComponent<PanelProps>[] = [
    LexerPanel,
    ParserPanel,
    AstPanel,
    SymbolTablePanel,
    SemanticPanel,
    TacPanel,
  ];

  it.each(FAMILY)("%s", (mode) => {
    for (const sample of LANGUAGE_SAMPLES[mode]) {
      const result = compile(sample.source, mode);
      for (const panel of PANELS) {
        const props: PanelProps = { result, onHoverLine: () => {}, onJumpTo: () => {} };
        expect(() => renderToString(createElement(panel, props)), sample.id).not.toThrow();
      }
    }
  }, 30_000); // renders 6 panels for every sample: slow under a parallel full-suite run
});

describe("highlighting with each mode's lexer", () => {
  /** Every non-blank decorated range as "text=class". */
  function marksOf(source: string, language?: Language): string[] {
    const doc = Text.of(source.split("\n"));
    const marks: string[] = [];
    buildTokenDecorations(doc, language).between(0, doc.length, (from, to, decoration) => {
      const text = doc.sliceString(from, to);
      if (text.trim() === "") return;
      marks.push(`${text}=${(decoration.spec as { class?: string }).class}`);
    });
    return marks;
  }

  it("Java: class words are keywords, boolean/double/void are types", () => {
    const marks = marksOf("public class Main { static void f(boolean b, double d) {} }", "java");
    for (const word of ["public", "class", "static"])
      expect(marks).toContain(`${word}=tok-keyword`);
    for (const word of ["void", "boolean", "double"]) expect(marks).toContain(`${word}=tok-type`);
    expect(marks).toContain("Main=tok-identifier");
  });

  it("C++: directives and using namespace are keywords, << is an operator", () => {
    const marks = marksOf("#include <iostream>\nusing namespace std;\ncout << 1; // hi", "cpp");
    expect(marks).toContain("#include <iostream>=tok-keyword");
    expect(marks).toContain("using=tok-keyword");
    expect(marks).toContain("namespace=tok-keyword");
    expect(marks).toContain("std=tok-identifier");
    expect(marks).toContain("<<=tok-operator");
    expect(marks).toContain(" // hi=tok-comment");
  });

  it("C: string and char literals; mini still lexes the same text its own way", () => {
    expect(marksOf("printf(\"%d\\n\", 'a');", "c")).toContain('"%d\\n"=tok-literal');
    expect(marksOf("char c = 'a';", "c")).toContain("'a'=tok-literal");
    // In mini, `class` and `double` are plain identifiers and '"' is an invalid character.
    expect(marksOf("class double", "mini")).toEqual([
      "class=tok-identifier",
      "double=tok-identifier",
    ]);
    expect(marksOf('"', "mini")).toEqual(['"=tok-error']);
  });

  it("contextual keywords come from the compiler, per mode", () => {
    const [classToken] = tokenize("class", "java").tokens;
    expect(isContextualKeyword(classToken, "java")).toBe(true);
    expect(isContextualKeyword(classToken, "c")).toBe(false);
    expect(isContextualKeyword(tokenize("using", "cpp").tokens[0], "cpp")).toBe(true);
    expect(CONTEXTUAL_KEYWORDS.mini.size).toBe(0);
  });
});

describe("language switch", () => {
  it("shows Mini | C | C++ | Java as a radio group with the current mode checked", () => {
    const html = renderToString(
      createElement(LanguageSwitch, { value: "cpp", onChange: () => {} }),
    );
    expect(html).toContain('role="radiogroup"');
    expect(textOf(html).split(/\s+/).filter(Boolean)).toEqual(["Mini", "C", "C++", "Java"]);
    expect(html).toMatch(/aria-checked="true"[^>]*data-language="cpp"/);
    expect(html.match(/aria-checked="false"/g)).toHaveLength(3);
  });
});

describe("Run panel", () => {
  function render(run: RunResult | null, isStale = false): string {
    return renderToString(
      createElement(RunPanel, {
        stdin: "12 30",
        onChangeStdin: () => {},
        onRun: () => {},
        run,
        isStale,
      }),
    );
  }

  it("before the first run: the stdin box, Run and an empty Output", () => {
    const html = render(null);
    const text = textOf(html);
    expect(text).toContain("Input (stdin)");
    expect(text).toContain("Run");
    expect(text).toContain("Not run yet");
    expect(html).toContain(">12 30</textarea>");
    expect(text).not.toContain("Edited since last run");
  });

  it("shows the program's output and the step count", () => {
    const sample = findSample("valid_input_sum", "java") as SampleProgram;
    const { run } = compile(sample.source, "java", { run: true, stdin: sample.stdin });
    const text = textOf(render(run ?? null));
    expect(text).toContain("12 + 30 = 42");
    expect(text).toContain(`Finished: ${run?.steps} instruction(s) executed`);
  });

  it("shows a runtime error with its line, and a not-run reason without a line", () => {
    const divide = '#include <stdio.h>\nint main() { int a = 0; printf("%d", 1 / a); return 0; }';
    const { run } = compile(divide, "c", { run: true });
    const text = textOf(render(run ?? null, true));
    expect(text).toContain("Stopped with an error");
    expect(text).toMatch(/\[Line 2\] Runtime Error: .*zero/i);
    expect(text).toContain("Edited since last run");

    const failed = compile("int main() { return 0 }", "c", { run: true }).run ?? null;
    const failedText = textOf(render(failed));
    expect(failedText).toContain("Program not run: fix the compile errors first");
    expect(failedText).not.toContain("[Line 0]");
  });
});

describe("App", () => {
  it("opens in mini with the language switch, the editor file name and the Run panel", () => {
    const text = textOf(renderToString(createElement(App)));
    expect(text).toContain("program.mini");
    expect(text).toContain("Input (stdin)");
    expect(text).toContain("Output");
    expect(text).toContain("C++");
    expect(text).toContain("Java");
  });
});
