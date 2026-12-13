/**
 * Global keyboard shortcuts: Ctrl+Enter (or Cmd+Enter) compiles,
 * Ctrl+Shift+Enter compiles and runs, Alt+1..6 opens a phase tab. Listens in the capture phase so it also works while
 * the editor has focus.
 */
import { useEffect, useRef } from "react";
import type { PhaseNumber } from "../compiler";

/** Handlers for {@link useGlobalShortcuts}. */
export interface ShortcutHandlers {
  onCompile: () => void;
  onRun: () => void;
  onSelectPhase: (phase: PhaseNumber) => void;
}

const PHASE_KEYS: Record<string, PhaseNumber> = {
  Digit1: 1,
  Digit2: 2,
  Digit3: 3,
  Digit4: 4,
  Digit5: 5,
  Digit6: 6,
};

/** Installs the shortcuts on `window` for the lifetime of the component. */
export function useGlobalShortcuts(handlers: ShortcutHandlers): void {
  const handlersRef = useRef(handlers);

  useEffect(() => {
    handlersRef.current = handlers;
  });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        event.stopPropagation();
        if (event.shiftKey) handlersRef.current.onRun();
        else handlersRef.current.onCompile();
        return;
      }
      // event.code, not event.key: Alt+digit types other characters on some layouts.
      const phase = PHASE_KEYS[event.code];
      if (event.altKey && !event.ctrlKey && !event.metaKey && phase !== undefined) {
        event.preventDefault();
        handlersRef.current.onSelectPhase(phase);
      }
    };
    window.addEventListener("keydown", onKeyDown, { capture: true });
    return () => window.removeEventListener("keydown", onKeyDown, { capture: true });
  }, []);
}
