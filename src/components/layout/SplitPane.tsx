/**
 * Two resizable columns with a hand-written drag handle. The split is kept
 * in React state only (not localStorage), and each side stays at least
 * 320 px wide. Below 1024 px (Tailwind `lg`) the panes stack vertically
 * and the handle is hidden.
 */
import {
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react";

/** Minimum width of each pane, in pixels. */
const MIN_PANE_PX = 320;

interface SplitPaneProps {
  left: ReactNode;
  right: ReactNode;
}

/** A horizontal split with a draggable (and keyboard-adjustable) divider. */
export default function SplitPane({ left, right }: SplitPaneProps) {
  const [percent, setPercent] = useState(46);
  const [dragging, setDragging] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  /** Clamps a requested split so both panes keep MIN_PANE_PX. */
  const clamp = (requested: number): number => {
    const width = containerRef.current?.clientWidth ?? 0;
    if (width <= MIN_PANE_PX * 2) return 50;
    const minPercent = (MIN_PANE_PX / width) * 100;
    return Math.min(100 - minPercent, Math.max(minPercent, requested));
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const container = containerRef.current;
    if (!dragging || container === null) return;
    const rect = container.getBoundingClientRect();
    setPercent(clamp(((event.clientX - rect.left) / rect.width) * 100));
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const steps: Record<string, number> = { ArrowLeft: -2, ArrowRight: 2 };
    const step = steps[event.key];
    if (step === undefined) return;
    event.preventDefault();
    setPercent((current) => clamp(current + step));
  };

  return (
    <div
      ref={containerRef}
      className={`flex min-h-0 flex-1 flex-col gap-3 px-5 pb-3 lg:flex-row lg:gap-0 ${
        dragging ? "cursor-col-resize select-none" : ""
      }`}
      style={{ "--split": `${percent}%` } as CSSProperties}
    >
      <div className="flex h-[70vh] min-h-0 min-w-0 flex-col lg:h-auto lg:w-[var(--split)] lg:shrink-0">
        {left}
      </div>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize editor and phase panes"
        aria-valuenow={Math.round(percent)}
        aria-valuemin={0}
        aria-valuemax={100}
        tabIndex={0}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={() => setDragging(false)}
        onPointerCancel={() => setDragging(false)}
        onKeyDown={onKeyDown}
        className="group hidden w-3 shrink-0 cursor-col-resize items-center justify-center focus-visible:outline-none lg:flex"
      >
        <span
          className={`h-12 w-1 rounded-full transition-all duration-150 group-hover:h-20 group-hover:bg-sky-400/70 group-focus-visible:h-20 group-focus-visible:bg-sky-400 ${
            dragging ? "h-20 bg-sky-400" : "bg-line-strong"
          }`}
        />
      </div>
      <div className="flex h-[80vh] min-h-0 min-w-0 flex-1 flex-col lg:h-auto">{right}</div>
    </div>
  );
}
