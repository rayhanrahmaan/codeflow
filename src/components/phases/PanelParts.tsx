/** Small building blocks used by several phase panels. */
import type { ReactNode } from "react";
import { CircleCheck, CircleX, Copy, Download, Info } from "lucide-react";
import { PHASE_VISUALS } from "../phaseMeta";
import type { TabId } from "../uiTypes";
import { glow } from "../ui/uiClasses";
import { copyText, downloadText } from "./panelUtils";

/** Panel heading: accent icon, title, caption and optional actions. */
export function PanelHeader({
  tab,
  title,
  actions,
}: {
  tab: TabId;
  title: string;
  actions?: ReactNode;
}) {
  const visual = PHASE_VISUALS[tab];
  return (
    <div className="relative flex items-center gap-3 px-4 pt-4 pb-1">
      <span
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
        style={{
          color: visual.accent,
          background: `color-mix(in srgb, ${visual.accent} 14%, transparent)`,
          boxShadow: glow(visual.accent, 24),
        }}
      >
        {visual.icon(18)}
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="text-lg leading-tight font-semibold text-ink">{title}</h2>
        <p className="truncate text-[13px] text-ink-3">{visual.caption}</p>
      </div>
      {actions !== undefined && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
    </div>
  );
}

const BANNER_TONES = {
  ok: { color: "var(--color-ok)", icon: <CircleCheck size={18} aria-hidden /> },
  error: { color: "var(--color-err)", icon: <CircleX size={18} aria-hidden /> },
  muted: { color: "var(--color-ink-2)", icon: <Info size={18} aria-hidden /> },
} as const;

/** A colored status banner (green for success, red for errors, gray for skipped). */
export function StatusBanner({
  tone,
  children,
}: {
  tone: "ok" | "error" | "muted";
  children: ReactNode;
}) {
  const { color, icon } = BANNER_TONES[tone];
  return (
    <div
      role="status"
      className="mx-4 my-3 flex animate-fade-in items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm leading-6"
      style={{
        color,
        borderColor: `color-mix(in srgb, ${color} 35%, transparent)`,
        background: `color-mix(in srgb, ${color} 9%, transparent)`,
      }}
    >
      <span className="mt-[3px] flex shrink-0">{icon}</span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

/** A small uppercase section heading inside a panel. */
export function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <h3 className="px-4 pt-4 pb-2 text-xs font-semibold tracking-wider text-ink-3 uppercase">
      {children}
    </h3>
  );
}

/** A small toolbar button (optionally with an icon, or acting as a toggle). */
export function ToolButton(props: {
  onClick: () => void;
  children: ReactNode;
  icon?: ReactNode;
  active?: boolean;
  title?: string;
}) {
  return (
    <button
      type="button"
      onClick={props.onClick}
      title={props.title}
      aria-pressed={props.active}
      className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[13px] font-medium transition-all duration-150 hover:-translate-y-px active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-sky-400 ${
        props.active
          ? "border-sky-400/60 bg-sky-400/15 text-sky-200"
          : "border-line text-ink-2 hover:border-line-strong hover:bg-raised hover:text-ink"
      }`}
    >
      {props.icon}
      {props.children}
    </button>
  );
}

/** "Copy" and "Download" buttons for a text export (DOT, TAC). */
export function ExportButtons({
  text,
  fileName,
  label,
}: {
  text: string;
  fileName: string;
  label: string;
}) {
  return (
    <>
      <ToolButton
        onClick={() => copyText(text)}
        title={`Copy ${label} to the clipboard`}
        icon={<Copy size={14} aria-hidden />}
      >
        Copy {label}
      </ToolButton>
      <ToolButton
        onClick={() => downloadText(fileName, text)}
        title={`Download ${fileName}`}
        icon={<Download size={14} aria-hidden />}
      >
        Download {fileName.slice(fileName.lastIndexOf("."))}
      </ToolButton>
    </>
  );
}

/** "Show more" for long lists (keeps very large programs fast). */
export function ShowMore({
  shown,
  total,
  onShowMore,
}: {
  shown: number;
  total: number;
  onShowMore: () => void;
}) {
  if (shown >= total) return null;
  return (
    <div className="flex items-center gap-3 px-4 py-3 text-[13px] text-ink-3">
      Showing {shown} of {total}.<ToolButton onClick={onShowMore}>Show more</ToolButton>
    </div>
  );
}

/** A "line N" badge. */
export function LineBadge({ line }: { line: number }) {
  return (
    <span className="rounded-md border border-line bg-raised px-1.5 font-mono text-xs leading-5 text-ink-3">
      line {line}
    </span>
  );
}
