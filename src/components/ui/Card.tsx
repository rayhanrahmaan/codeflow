/** Rounded panel surface with an optional accent top border and header. */
import type { ReactNode } from "react";

/** Props for {@link Card}. */
export interface CardProps {
  /** Accent color for the top border and the header icon. */
  accent?: string;
  /** CSS background for the top border, e.g. a gradient; overrides `accent` there. */
  accentBackground?: string;
  icon?: ReactNode;
  title?: ReactNode;
  /** Muted text under the title. */
  caption?: ReactNode;
  /** Buttons shown at the right of the header. */
  actions?: ReactNode;
  className?: string;
  children?: ReactNode;
}

/** A card. The header is rendered only when a title is given. */
export default function Card({
  accent,
  accentBackground,
  icon,
  title,
  caption,
  actions,
  className = "",
  children,
}: CardProps) {
  const bar = accentBackground ?? accent;
  return (
    <section
      className={`relative overflow-hidden rounded-xl border border-line bg-panel ${className}`}
    >
      {bar !== undefined && (
        <div aria-hidden className="absolute inset-x-0 top-0 h-0.5" style={{ background: bar }} />
      )}
      {title !== undefined && (
        <header className="flex items-start gap-3 px-4 pt-4 pb-3">
          {icon !== undefined && (
            <span
              className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-raised"
              style={{ color: accent }}
            >
              {icon}
            </span>
          )}
          <div className="min-w-0 flex-1">
            <h2 className="text-lg leading-tight font-semibold text-ink">{title}</h2>
            {caption !== undefined && <p className="mt-0.5 text-[13px] text-ink-3">{caption}</p>}
          </div>
          {actions !== undefined && (
            <div className="flex shrink-0 items-center gap-1">{actions}</div>
          )}
        </header>
      )}
      {children}
    </section>
  );
}
