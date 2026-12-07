/**
 * The right-hand pane: one tab per phase plus "All Diagnostics".
 * Each phase tab shows its panel from src/components/phases/.
 */
import { sortDiagnostics, type CompilationResult, type PhaseNumber } from "../compiler";
import DiagnosticList from "./DiagnosticList";
import { PHASE_VISUALS } from "./phaseMeta";
import { phaseErrorCount } from "./phaseSummary";
import AstPanel from "./phases/AstPanel";
import LexerPanel from "./phases/LexerPanel";
import ParserPanel from "./phases/ParserPanel";
import SemanticPanel from "./phases/SemanticPanel";
import SymbolTablePanel from "./phases/SymbolTablePanel";
import TacPanel from "./phases/TacPanel";
import Tabs, { type TabItem } from "./ui/Tabs";
import { TAB_LABELS, type SourceLinkProps, type TabId } from "./uiTypes";

interface PhaseTabsProps extends SourceLinkProps {
  result: CompilationResult;
  activeTab: TabId;
  onSelectTab: (tab: TabId) => void;
}

/** Tab order, with the phase each tab belongs to (none for All Diagnostics). */
const TAB_ORDER: readonly { tab: TabId; phase: PhaseNumber | null }[] = [
  { tab: "lexer", phase: 1 },
  { tab: "parser", phase: 2 },
  { tab: "ast", phase: 3 },
  { tab: "symbols", phase: 4 },
  { tab: "semantic", phase: 5 },
  { tab: "tac", phase: 6 },
  { tab: "diagnostics", phase: null },
];

/** Tab strip plus the active panel. */
export default function PhaseTabs(props: PhaseTabsProps) {
  const { result, activeTab, onSelectTab } = props;
  const totalErrors =
    result.lexicalErrors.length + result.syntaxErrors.length + result.semanticErrors.length;
  const items: TabItem<TabId>[] = TAB_ORDER.map(({ tab, phase }) => ({
    id: tab,
    label: TAB_LABELS[tab],
    icon: PHASE_VISUALS[tab].icon(16),
    accent: PHASE_VISUALS[tab].accent,
    count: phase === null ? totalErrors : phaseErrorCount(result, phase),
    countColor: "var(--color-err)",
  }));
  return (
    <section
      aria-label="Phase details"
      className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-line bg-panel/85 backdrop-blur-md"
    >
      <Tabs
        items={items}
        active={activeTab}
        onChange={onSelectTab}
        ariaLabel="Compiler phase"
        idPrefix="phase"
      />
      <div
        key={activeTab}
        id="phase-panel"
        role="tabpanel"
        aria-labelledby={`phase-tab-${activeTab}`}
        className="min-h-0 flex-1 animate-fade-in overflow-auto"
      >
        {renderTab(props)}
      </div>
    </section>
  );
}

/** Content of the active tab: one panel per phase, or the full diagnostics list. */
function renderTab(props: PhaseTabsProps) {
  const { result, activeTab, onHoverLine, onJumpTo } = props;
  const panelProps = { result, onHoverLine, onJumpTo };
  switch (activeTab) {
    case "lexer":
      return <LexerPanel {...panelProps} />;
    case "parser":
      return <ParserPanel {...panelProps} />;
    case "ast":
      return <AstPanel {...panelProps} />;
    case "symbols":
      return <SymbolTablePanel {...panelProps} />;
    case "semantic":
      return <SemanticPanel {...panelProps} />;
    case "tac":
      return <TacPanel {...panelProps} />;
    case "diagnostics": {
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
  }
}
