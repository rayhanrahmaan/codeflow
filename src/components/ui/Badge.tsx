/** Small pill label tinted with any CSS color. */
import type { ReactNode } from "react";

/** Props for {@link Badge}. */
export interface BadgeProps {
  /** Any CSS color (hex recommended); the background is a translucent tint of it. */
  color: string;
  children: ReactNode;
  className?: string;
  title?: string;
}

/** A rounded pill whose text, border and background derive from one color. */
export default function Badge({ color, children, className = "", title }: BadgeProps) {
  return (
    <span
      title={title}
      className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-xs font-medium leading-none whitespace-nowrap ${className}`}
      style={{
        color,
        borderColor: `color-mix(in srgb, ${color} 35%, transparent)`,
        backgroundColor: `color-mix(in srgb, ${color} 12%, transparent)`,
      }}
    >
      {children}
    </span>
  );
}
