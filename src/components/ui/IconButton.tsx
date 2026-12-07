/** Square icon-only button. `label` becomes both the tooltip and the aria-label. */
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { PRESSABLE_CLASSES } from "./uiClasses";

/** Props for {@link IconButton}. */
export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "title"> {
  /** Accessible name and tooltip text. Required: icon buttons have no visible text. */
  label: string;
  icon: ReactNode;
  size?: "sm" | "md";
}

/** An icon-only ghost button with a tooltip. */
export default function IconButton({
  label,
  icon,
  size = "sm",
  className = "",
  type = "button",
  ...rest
}: IconButtonProps) {
  const box = size === "sm" ? "h-8 w-8" : "h-9 w-9";
  return (
    <button
      type={type}
      title={label}
      aria-label={label}
      className={`${PRESSABLE_CLASSES} ${box} border border-transparent text-ink-2 hover:border-line hover:bg-raised hover:text-ink ${className}`}
      {...rest}
    >
      {icon}
    </button>
  );
}
