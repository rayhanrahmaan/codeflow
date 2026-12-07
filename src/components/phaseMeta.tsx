/**
 * Visual identity of each tab: icon, accent color and a one-line caption.
 * Pure presentation data; the phase logic lives in src/compiler/.
 */
import type { ReactNode } from "react";
import { Binary, ListTree, Network, ScanText, ShieldCheck, Table2, Terminal } from "lucide-react";
import type { TabId } from "./uiTypes";

/** How one tab/phase is drawn. */
export interface PhaseVisual {
  accent: string;
  /** CSS background for gradient accents (only TAC has one). */
  accentBackground: string;
  icon: (size: number) => ReactNode;
  caption: string;
}

/** Visual identity per tab. */
export const PHASE_VISUALS: Record<TabId, PhaseVisual> = {
  lexer: {
    accent: "var(--color-lexer)",
    accentBackground: "var(--color-lexer)",
    icon: (size) => <ScanText size={size} aria-hidden />,
    caption: "Hand-written DFA splits the source into tokens.",
  },
  parser: {
    accent: "var(--color-parser)",
    accentBackground: "var(--color-parser)",
    icon: (size) => <ListTree size={size} aria-hidden />,
    caption: "Recursive descent with panic-mode error recovery.",
  },
  ast: {
    accent: "var(--color-ast)",
    accentBackground: "var(--color-ast)",
    icon: (size) => <Network size={size} aria-hidden />,
    caption: "Abstract syntax tree built by the parser.",
  },
  symbols: {
    accent: "var(--color-symbols)",
    accentBackground: "var(--color-symbols)",
    icon: (size) => <Table2 size={size} aria-hidden />,
    caption: "Every declaration with its type and scope.",
  },
  semantic: {
    accent: "var(--color-semantic)",
    accentBackground: "var(--color-semantic)",
    icon: (size) => <ShieldCheck size={size} aria-hidden />,
    caption: "Type checking and declaration rules.",
  },
  tac: {
    accent: "var(--color-tac)",
    accentBackground: "linear-gradient(90deg, var(--color-tac), var(--color-tac-end))",
    icon: (size) => <Binary size={size} aria-hidden />,
    caption: "Three-address code, generated only when there are no errors.",
  },
  diagnostics: {
    accent: "var(--color-ink-2)",
    accentBackground: "var(--color-ink-2)",
    icon: (size) => <Terminal size={size} aria-hidden />,
    caption: "Every error and warning from every phase.",
  },
};

/** Status colors from the design tokens (CSS variables, so they follow the theme). */
export const STATUS_COLORS = {
  success: "var(--color-ok)",
  error: "var(--color-err)",
  warning: "var(--color-warn)",
  skipped: "var(--color-skip)",
} as const;
