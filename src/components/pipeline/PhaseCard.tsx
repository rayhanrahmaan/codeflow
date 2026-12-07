/**
 * One phase card in the pipeline bar: number, icon, name, status icon,
 * error count and time. Accent glow on success, red on error, dimmed when
 * skipped; lifted when its tab is open.
 */
import { CircleCheck, CircleX, Minus } from "lucide-react";
import type { PhaseStatus } from "../../compiler";
import type { PhaseVisual } from "../phaseMeta";
import { STATUS_COLORS } from "../phaseMeta";
import { glow } from "../ui/uiClasses";

/** Props for {@link PhaseCard}. */
export interface PhaseCardProps {
  phase: number;
  name: string;
  status: PhaseStatus;
  errors: number;
  timeMs: number;
  visual: PhaseVisual;
  /** Its tab is open (or the walkthrough is on it). */
  active: boolean;
  /** One-shot animation after an explicit compile. */
  flash: "pulse" | "shake" | null;
  onClick: () => void;
}

const STATUS_ICON = {
  success: <CircleCheck size={16} aria-hidden />,
  error: <CircleX size={16} aria-hidden />,
  skipped: <Minus size={16} aria-hidden />,
} as const;

/** A clickable phase card. */
export default function PhaseCard(props: PhaseCardProps) {
  const { phase, name, status, errors, timeMs, visual, active, flash } = props;
  const statusColor = status === "error" ? STATUS_COLORS.error : visual.accent;
  const border =
    status === "success"
      ? `color-mix(in srgb, ${visual.accent} ${active ? 70 : 38}%, transparent)`
      : status === "error"
        ? `color-mix(in srgb, ${STATUS_COLORS.error} ${active ? 80 : 50}%, transparent)`
        : "var(--color-line)";
  const shadow =
    status === "skipped"
      ? "none"
      : glow(status === "error" ? STATUS_COLORS.error : visual.accent, active ? 28 : 20);
  const animation =
    flash === "pulse" ? "animate-pulse-once" : flash === "shake" ? "animate-shake" : "";

  return (
    <button
      type="button"
      onClick={props.onClick}
      aria-pressed={active}
      title={`Phase ${phase}: ${name} (${status}). Alt+${phase} opens its tab.`}
      className={`group relative flex min-w-[9.5rem] flex-1 items-center gap-3 rounded-xl border bg-panel/80 px-3 backdrop-blur-[2px] py-2.5 text-left transition-all duration-200 hover:-translate-y-0.5 hover:bg-raised/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400 ${
        active ? "-translate-y-0.5 bg-raised/85" : ""
      } ${status === "skipped" ? "opacity-55" : ""} ${animation}`}
      style={{ borderColor: border, boxShadow: shadow }}
    >
      <span
        className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
        style={{
          color: status === "skipped" ? STATUS_COLORS.skipped : visual.accent,
          background:
            status === "skipped"
              ? "color-mix(in srgb, var(--color-skip) 12%, transparent)"
              : `color-mix(in srgb, ${visual.accent} 14%, transparent)`,
        }}
      >
        {visual.icon(18)}
        <span className="absolute -top-1.5 -left-1.5 flex h-5 w-5 items-center justify-center rounded-full border border-line bg-app text-xs font-semibold text-ink-2">
          {phase}
        </span>
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="truncate text-sm font-semibold text-ink">{name}</span>
          <span
            className="flex shrink-0"
            style={{ color: status === "skipped" ? STATUS_COLORS.skipped : statusColor }}
          >
            {STATUS_ICON[status]}
          </span>
        </span>
        <span className="mt-0.5 flex items-center gap-2 text-xs text-ink-3">
          {status === "skipped" ? (
            <span>skipped</span>
          ) : (
            <span style={{ color: errors > 0 ? STATUS_COLORS.error : undefined }}>
              {errors} {errors === 1 ? "error" : "errors"}
            </span>
          )}
          <span aria-hidden>·</span>
          <span className="font-mono">{timeMs.toFixed(2)} ms</span>
        </span>
      </span>
      {active && (
        <span
          aria-hidden
          className="absolute inset-x-3 -bottom-px h-0.5 rounded-full"
          style={{ background: status === "error" ? STATUS_COLORS.error : visual.accentBackground }}
        />
      )}
    </button>
  );
}
