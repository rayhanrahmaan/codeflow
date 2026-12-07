/** Friendly placeholder shown when a panel has nothing to display. */
import type { ReactNode } from "react";
import { glow } from "./uiClasses";

/** Props for {@link EmptyState}. */
export interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  description?: ReactNode;
  /** Optional button(s) under the text. */
  action?: ReactNode;
  /** Icon tint. */
  accent?: string;
}

/** A centered icon, title and description. */
export default function EmptyState({
  icon,
  title,
  description,
  action,
  accent = "var(--color-ink-3)",
}: EmptyStateProps) {
  return (
    <div className="flex animate-fade-in flex-col items-center justify-center gap-3 px-6 py-12 text-center">
      <span
        className="flex h-14 w-14 items-center justify-center rounded-2xl border border-line bg-raised"
        style={{ color: accent, boxShadow: glow(accent, 24, -6) }}
      >
        {icon}
      </span>
      <p className="text-base font-semibold text-ink">{title}</p>
      {description !== undefined && (
        <div className="max-w-md text-sm leading-relaxed text-ink-2">{description}</div>
      )}
      {action}
    </div>
  );
}
