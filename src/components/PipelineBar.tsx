/**
 * The six phase "pills": Lexer -> Parser -> AST -> Symbols -> Semantic -> TAC.
 * Each pill shows the phase status (green / red / gray), its error count and
 * its time. Clicking a pill opens that phase's tab.
 */
import { Fragment } from "react";
import {
  PHASE_NAMES,
  type CompilationResult,
  type PhaseNumber,
  type PhaseStatus,
} from "../compiler";
import { PHASE_TABS, type TabId } from "./uiTypes";
import { phaseErrorCount, phaseTimeMs } from "./phaseSummary";

interface PipelineBarProps {
  result: CompilationResult;
  activeTab: TabId;
  onSelectTab: (tab: TabId) => void;
}

const STATUS_STYLES: Record<PhaseStatus, string> = {
  success: "border-emerald-600 bg-emerald-950 text-emerald-300",
  error: "border-rose-600 bg-rose-950 text-rose-300",
  skipped: "border-slate-600 bg-slate-800 text-slate-400",
};

const STATUS_ICONS: Record<PhaseStatus, string> = { success: "✓", error: "✗", skipped: "–" };

const PHASES: readonly PhaseNumber[] = [1, 2, 3, 4, 5, 6];

export default function PipelineBar({ result, activeTab, onSelectTab }: PipelineBarProps) {
  return (
    <nav
      aria-label="Compiler phases"
      className="flex flex-wrap items-center gap-1 border-b border-slate-800 bg-slate-900/60 px-4 py-2"
    >
      {PHASES.map((phase) => {
        const status = result.phaseStatus[phase];
        const tab = PHASE_TABS[phase];
        const errors = phaseErrorCount(result, phase);
        const isActive = activeTab === tab;
        return (
          <Fragment key={phase}>
            {phase > 1 && <span className="text-slate-600">→</span>}
            <button
              type="button"
              onClick={() => onSelectTab(tab)}
              className={`rounded-full border px-3 py-1 text-xs ${STATUS_STYLES[status]} ${
                isActive ? "ring-2 ring-sky-400" : ""
              }`}
              title={`Phase ${phase}: ${PHASE_NAMES[phase]} (${status})`}
            >
              <span className="font-semibold">
                {STATUS_ICONS[status]} {phase}. {PHASE_NAMES[phase]}
              </span>
              <span className="ml-2 opacity-80">
                {status === "skipped" ? "skipped" : `${errors} err`} ·{" "}
                {phaseTimeMs(result, phase).toFixed(2)} ms
              </span>
            </button>
          </Fragment>
        );
      })}
    </nav>
  );
}
