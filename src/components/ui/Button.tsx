/** Button with variants, sizes, an optional left icon and a loading spinner. */
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { LoaderCircle } from "lucide-react";
import { PRESSABLE_CLASSES } from "./uiClasses";

/** Visual style of a Button. `primary` is the indigo-to-cyan gradient. */
export type ButtonVariant = "primary" | "success" | "ghost" | "danger";
/** Button size: `sm` for toolbars, `md` for the header. */
export type ButtonSize = "sm" | "md";

/** Props for {@link Button}; all native button attributes are passed through. */
export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Icon shown before the label (hidden while loading). */
  icon?: ReactNode;
  /** Shows a spinner and disables the button. */
  loading?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "text-white bg-gradient-to-r from-indigo-500 to-cyan-500 shadow-[var(--glow-primary)] hover:brightness-110",
  success: "text-on-accent bg-ok hover:brightness-110",
  ghost:
    "text-ink-2 border border-line bg-transparent hover:bg-raised hover:text-ink hover:border-line-strong",
  danger: "text-white bg-rose-600 hover:bg-rose-500",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-[13px] gap-1.5",
  md: "h-9 px-4 text-sm gap-2",
};

/** A styled button. */
export default function Button({
  variant = "ghost",
  size = "md",
  icon,
  loading = false,
  disabled,
  className = "",
  children,
  type = "button",
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled === true || loading}
      aria-busy={loading || undefined}
      className={`${PRESSABLE_CLASSES} ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...rest}
    >
      {loading ? <LoaderCircle size={16} className="animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  );
}
