/**
 * Walkthrough: steps through the six phases (about 700 ms each), calling
 * `onStep` for every phase so the dashboard can switch tabs. Supports pause,
 * resume and stop.
 */
import { useEffect, useRef, useState } from "react";
import type { PhaseNumber } from "../../compiler";

/** Time spent on each phase during the walkthrough. */
export const WALKTHROUGH_STEP_MS = 700;

/** `idle` = not running, `playing` = advancing, `paused` = frozen on a phase. */
export type WalkthroughMode = "idle" | "playing" | "paused";

/** State and controls returned by {@link useWalkthrough}. */
export interface Walkthrough {
  mode: WalkthroughMode;
  /** The phase being shown, or null when idle. */
  phase: PhaseNumber | null;
  /** Starts from phase 1, or resumes when paused. */
  play: () => void;
  pause: () => void;
  stop: () => void;
}

/** Runs the phase walkthrough. */
export function useWalkthrough(onStep: (phase: PhaseNumber) => void): Walkthrough {
  const [mode, setMode] = useState<WalkthroughMode>("idle");
  const [phase, setPhase] = useState<PhaseNumber>(1);
  const onStepRef = useRef(onStep);

  useEffect(() => {
    onStepRef.current = onStep;
  });

  useEffect(() => {
    if (mode !== "playing") return;
    const timer = setTimeout(() => {
      if (phase >= 6) {
        setMode("idle");
        return;
      }
      const next = (phase + 1) as PhaseNumber;
      setPhase(next);
      onStepRef.current(next);
    }, WALKTHROUGH_STEP_MS);
    return () => clearTimeout(timer);
  }, [mode, phase]);

  const play = () => {
    if (mode === "paused") {
      setMode("playing");
      return;
    }
    setPhase(1);
    onStepRef.current(1);
    setMode("playing");
  };

  return {
    mode,
    phase: mode === "idle" ? null : phase,
    play,
    pause: () => setMode((current) => (current === "playing" ? "paused" : current)),
    stop: () => setMode("idle"),
  };
}
