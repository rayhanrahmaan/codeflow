/**
 * The six phase cards, Lexer -> Parser -> AST -> Symbols -> Semantic -> TAC,
 * joined by connectors. A dot flows along the connectors after a compile and
 * during the walkthrough. Clicking a card opens that phase's tab.
 */
import { Fragment } from "react";
import { Pause, Play, Square } from "lucide-react";
import { PHASE_NAMES, type CompilationResult, type PhaseNumber } from "../../compiler";
import { PHASE_VISUALS } from "../phaseMeta";
import { phaseErrorCount, phaseTimeMs } from "../phaseSummary";
import Button from "../ui/Button";
import IconButton from "../ui/IconButton";
import { PHASE_TABS, type TabId } from "../uiTypes";
import PhaseCard from "./PhaseCard";
import { useWalkthrough } from "./useWalkthrough";

interface PipelineBarProps {
  result: CompilationResult;
  activeTab: TabId;
  onSelectTab: (tab: TabId) => void;
  /** Changes on every explicit compile; replays the pulse/shake/flow animations. */
  flashId: number;
}

const PHASES: readonly PhaseNumber[] = [1, 2, 3, 4, 5, 6];

/** The pipeline bar with the walkthrough controls. */
export default function PipelineBar({ result, activeTab, onSelectTab, flashId }: PipelineBarProps) {
  const walkthrough = useWalkthrough((phase) => onSelectTab(PHASE_TABS[phase]));
  const firstFailing = PHASES.find((phase) => result.phaseStatus[phase] === "error");

  const flashFor = (phase: PhaseNumber) => {
    if (flashId === 0) return null;
    if (phase === firstFailing) return "shake";
    if (phase === 6 && result.phaseStatus[6] === "success") return "pulse";
    return null;
  };

  return (
    <nav aria-label="Compiler phases" className="flex items-center gap-3 px-5 pt-4 pb-3">
      <div className="flex min-w-0 flex-1 items-center overflow-x-auto px-1 py-2">
        {PHASES.map((phase) => {
          const tab = PHASE_TABS[phase];
          const status = result.phaseStatus[phase];
          const previousStatus = phase > 1 ? result.phaseStatus[(phase - 1) as PhaseNumber] : null;
          const isActive =
            walkthrough.phase === null ? activeTab === tab : walkthrough.phase === phase;
          const lit =
            previousStatus !== null && previousStatus !== "skipped" && status !== "skipped";
          const flowing = walkthrough.mode === "playing" && walkthrough.phase === phase;
          return (
            <Fragment key={phase}>
              {phase > 1 && (
                <Connector
                  from={PHASE_VISUALS[PHASE_TABS[(phase - 1) as PhaseNumber]].accent}
                  to={PHASE_VISUALS[tab].accent}
                  lit={lit}
                  dot={flowing ? "loop" : lit && flashId > 0 ? "once" : null}
                  replayKey={`${flashId}-${phase}-${flowing ? "w" : "c"}`}
                />
              )}
              <PhaseCard
                key={`${phase}-${flashId}`}
                phase={phase}
                name={PHASE_NAMES[phase]}
                status={status}
                errors={phaseErrorCount(result, phase)}
                timeMs={phaseTimeMs(result, phase)}
                visual={PHASE_VISUALS[tab]}
                active={isActive}
                flash={flashFor(phase)}
                onClick={() => onSelectTab(tab)}
              />
            </Fragment>
          );
        })}
      </div>

      <div className="flex shrink-0 items-center gap-1">
        {walkthrough.mode === "playing" ? (
          <Button size="sm" icon={<Pause size={15} aria-hidden />} onClick={walkthrough.pause}>
            Pause
          </Button>
        ) : (
          <Button
            size="sm"
            variant={walkthrough.mode === "paused" ? "success" : "ghost"}
            icon={<Play size={15} aria-hidden />}
            onClick={walkthrough.play}
            title="Step through the six phases, about 0.7 s each"
          >
            {walkthrough.mode === "paused" ? "Resume" : "Walkthrough"}
          </Button>
        )}
        {walkthrough.mode !== "idle" && (
          <IconButton
            label="Stop walkthrough"
            icon={<Square size={14} aria-hidden />}
            onClick={walkthrough.stop}
          />
        )}
      </div>
    </nav>
  );
}

interface ConnectorProps {
  from: string;
  to: string;
  /** Both neighbouring phases ran. */
  lit: boolean;
  dot: "loop" | "once" | null;
  /** Changing this restarts the dot animation. */
  replayKey: string;
}

/** The line between two cards, with an optional moving dot. */
function Connector({ from, to, lit, dot, replayKey }: ConnectorProps) {
  return (
    <span aria-hidden className="relative mx-1 h-0.5 w-6 shrink-0 rounded-full lg:w-8">
      <span
        className="absolute inset-0 rounded-full transition-opacity duration-200"
        style={{
          background: lit
            ? `linear-gradient(90deg, ${from}, ${to})`
            : "repeating-linear-gradient(90deg, var(--color-skip) 0 4px, transparent 4px 8px)",
          opacity: lit ? 0.75 : 0.6,
        }}
      />
      {dot !== null && (
        <span
          key={replayKey}
          className={`absolute -top-[3px] h-2 w-2 rounded-full bg-ink opacity-0 shadow-[0_0_10px_2px_color-mix(in_srgb,var(--color-ink)_45%,transparent)] ${
            dot === "loop" ? "animate-flow" : "animate-flow-once"
          }`}
        />
      )}
    </span>
  );
}
