/**
 * Dark / light theme. The theme is a `data-theme` attribute on <html>; all
 * colors are CSS variables in index.css that switch on it. The choice lives in
 * React state only (this session, no localStorage). On first load it follows
 * the OS setting (`prefers-color-scheme`), with dark as the fallback.
 */

/** The two themes. */
export type Theme = "dark" | "light";

/** The OS preference: light only if the OS asks for it, otherwise dark. */
export function preferredTheme(): Theme {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return "dark";
  return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

/** Sets `data-theme` on <html> so the CSS variables switch. */
export function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
}
