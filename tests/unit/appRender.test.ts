/**
 * Smoke test: the whole dashboard renders to HTML without crashing.
 * (Server-side rendering in Node; CodeMirror itself only starts in a browser.)
 */
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import App from "../../src/App";
import { PROJECT_TITLE, TEAM_NAME } from "../../src/config";

describe("App", () => {
  it("renders the header, the six phase pills, the tabs and the console", () => {
    const html = renderToString(createElement(App));
    expect(html).toContain(PROJECT_TITLE.replace("&", "&amp;"));
    expect(html).toContain(TEAM_NAME.replace("<", "&lt;").replace(">", "&gt;"));
    for (const phase of ["Lexer", "Parser", "AST", "Symbol Table", "Semantic", "TAC"]) {
      expect(html).toContain(phase);
    }
    expect(html).toContain("All Diagnostics");
    expect(html).toContain("Compilation succeeded.");
    expect(html).toContain("Manual sample (Section 5.5)");
    // The background grid is on by default, below the app content.
    expect(html).toContain('class="app-grid"');
    expect(html).toContain("app-content");
    expect(html).toContain("Hide background grid");
  });
});
