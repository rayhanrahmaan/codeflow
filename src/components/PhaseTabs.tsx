/**
 * The right-hand pane: one tab per phase plus "All Diagnostics".
 * The detailed phase panels are added in STEP 9; until then each phase tab
 * shows a short summary.
 */
import { sortDiagnostics, type CompilationResult } from "../compiler";
import DiagnosticList from "./DiagnosticList";
import { TAB_LABELS, type SourceLinkProps, type TabId } from "./uiTypes";

interface PhaseTabsProps extends SourceLinkProps {
  result: CompilationResult;
  activeTab: TabId;
  onSelectTab: (tab: TabId) => void;
}

const TAB_ORDER: readonly TabId[] = [
  "lexer",
  "parser",
  "ast",
  "symbols",
  "semantic",
  "tac",
  "diagnostics",
];

export default function PhaseTabs(props: PhaseTabsProps) {
  const { activeTab, onSelectTab } = props;
  return (
    <section aria-label="Phase details" className="flex min-h-0 flex-col bg-slate-900">
      <div role="tablist" className="flex flex-wrap border-b border-slate-800">
        {TAB_ORDER.map((tab) => (
          <button
            key={tab}
            type="button"
            role="tab"
            aria-selected={activeTab === tab}
            onClick={() => onSelectTab(tab)}
            className={`px-3 py-2 text-xs ${
              activeTab === tab
                ? "border-b-2 border-sky-400 text-sky-300"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            {TAB_LABELS[tab]}
          </button>
        ))}
      </div>
      <div role="tabpanel" className="min-h-0 flex-1 overflow-auto">
        {renderTab(props)}
      </div>
    </section>
  );
}

/** Content of the active tab. */
function renderTab(props: PhaseTabsProps) {
  const { result, activeTab, onHoverLine, onJumpTo } = props;
  if (activeTab === "diagnostics") {
    const all = sortDiagnostics([
      ...result.lexicalErrors,
      ...result.syntaxErrors,
      ...result.semanticErrors,
      ...result.semanticWarnings,
    ]);
    return (
      <DiagnosticList
        diagnostics={all}
        emptyMessage="No errors or warnings in any phase."
        onHoverLine={onHoverLine}
        onJumpTo={onJumpTo}
      />
    );
  }
  return <PhaseSummary result={result} tab={activeTab} />;
}

/** Temporary per-phase summary (replaced by the full panels in STEP 9). */
function PhaseSummary({ result, tab }: { result: CompilationResult; tab: TabId }) {
  const lines: Record<TabId, string> = {
    lexer: `${result.tokens.length} tokens, ${result.lexicalErrors.length} lexical error(s)`,
    parser: `${result.syntaxErrors.length} syntax error(s), ${result.parseTrace.length} trace entries`,
    ast: result.ast === null ? "No AST" : `${result.ast.statements.length} top-level statement(s)`,
    symbols: `${result.symbolTable.scopes.length} scope(s)`,
    semantic: `${result.semanticErrors.length} error(s), ${result.semanticWarnings.length} warning(s)`,
    tac:
      result.tac === null
        ? (result.tacSkippedReason ?? "Skipped")
        : `${result.tac.length} instruction(s)`,
    diagnostics: "",
  };
  return (
    <div className="p-4 text-sm text-slate-300">
      <p className="mb-2 font-semibold">{TAB_LABELS[tab]}</p>
      <p>{lines[tab]}</p>
      <p className="mt-4 text-xs text-slate-500">Detailed panel coming in Step 9.</p>
    </div>
  );
}
