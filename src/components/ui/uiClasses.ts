/** Class strings shared by several ui/ primitives. */

/** Base classes for anything pressable: focus ring, hover lift, press scale 0.97. */
export const PRESSABLE_CLASSES =
  "inline-flex items-center justify-center rounded-lg font-medium select-none transition-all duration-150 " +
  "hover:-translate-y-px active:translate-y-0 active:scale-[0.97] " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400 " +
  "disabled:opacity-50 disabled:hover:translate-y-0 disabled:active:scale-100";

/**
 * A colored glow. In the light theme `--glow-mix` makes it a soft shadow.
 * Works with `var(...)` colors, e.g. glow("var(--color-lexer)", 24).
 */
export function glow(color: string, blur: number, spread = -8): string {
  return `0 0 ${blur}px ${spread}px color-mix(in srgb, ${color} var(--glow-mix), transparent)`;
}
