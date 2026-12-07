/**
 * Phase 1 panel: the token stream as a sortable, filterable table
 * (# | Token Type | Lexeme | Line | Column). Category chips with counts
 * filter the table; clicking a row selects it and jumps to its line.
 */
import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Search, X } from "lucide-react";
import {
  tokenCategory,
  type CompilationResult,
  type Token,
  type TokenCategory,
} from "../../compiler";
import DiagnosticList from "../DiagnosticList";
import Badge from "../ui/Badge";
import type { SourceLinkProps } from "../uiTypes";
import { PanelHeader, SectionTitle, ShowMore, StatusBanner } from "./PanelParts";
import { CATEGORY_COLORS, PAGE_SIZE } from "./panelUtils";

interface LexerPanelProps extends SourceLinkProps {
  result: CompilationResult;
}

type SortKey = "index" | "type" | "lexeme" | "line";

interface TokenRow extends Token {
  index: number;
  category: TokenCategory;
}

const CATEGORIES: readonly TokenCategory[] = [
  "keyword",
  "identifier",
  "literal",
  "operator",
  "delimiter",
  "error",
];

const COLUMN_TITLES: Record<SortKey, string> = {
  index: "#",
  type: "Token Type",
  lexeme: "Lexeme",
  line: "Line",
};

/** Compares two rows by the chosen column (ties keep source order). */
function compareRows(a: TokenRow, b: TokenRow, key: SortKey): number {
  switch (key) {
    case "index":
      return a.index - b.index;
    case "type":
      return a.type.localeCompare(b.type) || a.index - b.index;
    case "lexeme":
      return a.lexeme.localeCompare(b.lexeme) || a.index - b.index;
    case "line":
      return a.line - b.line || a.column - b.column;
  }
}

/** The Tokens tab. */
export default function LexerPanel({ result, onHoverLine, onJumpTo }: LexerPanelProps) {
  const [filterText, setFilterText] = useState("");
  const [category, setCategory] = useState<TokenCategory | "all">("all");
  const [sortKey, setSortKey] = useState<SortKey>("index");
  const [ascending, setAscending] = useState(true);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [selected, setSelected] = useState<number | null>(null);

  const rows: TokenRow[] = useMemo(
    () =>
      result.tokens.map((token, i) => ({
        ...token,
        index: i + 1,
        category: tokenCategory(token.type),
      })),
    [result.tokens],
  );

  const counts = new Map<TokenCategory, number>();
  for (const row of rows) counts.set(row.category, (counts.get(row.category) ?? 0) + 1);

  const needle = filterText.trim().toLowerCase();
  const visible = rows
    .filter((row) => category === "all" || row.category === category)
    .filter(
      (row) =>
        needle === "" ||
        row.lexeme.toLowerCase().includes(needle) ||
        row.type.toLowerCase().includes(needle),
    )
    .sort((a, b) => (ascending ? 1 : -1) * compareRows(a, b, sortKey));

  const sortBy = (key: SortKey) => {
    if (key === sortKey) setAscending(!ascending);
    else {
      setSortKey(key);
      setAscending(true);
    }
  };

  const errorCount = result.lexicalErrors.length;

  return (
    <div>
      <PanelHeader tab="lexer" title="Tokens" />
      {errorCount === 0 ? (
        <StatusBanner tone="ok">
          No lexical errors: {result.tokens.length} tokens (including EOF).
        </StatusBanner>
      ) : (
        <StatusBanner tone="error">
          {errorCount} lexical error(s). Scanning continued after each one.
        </StatusBanner>
      )}

      <div className="flex flex-wrap items-center gap-2 px-4 pb-3">
        {CATEGORIES.map((c) => {
          const active = category === c;
          const color = CATEGORY_COLORS[c];
          return (
            <button
              key={c}
              type="button"
              aria-pressed={active}
              onClick={() => setCategory(active ? "all" : c)}
              className="inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium transition-all duration-150 hover:-translate-y-px focus-visible:outline-2 focus-visible:outline-sky-400"
              style={{
                color: active ? "var(--color-on-accent)" : color,
                borderColor: `color-mix(in srgb, ${color} ${active ? 90 : 35}%, transparent)`,
                background: active ? color : `color-mix(in srgb, ${color} 8%, transparent)`,
              }}
            >
              {c}:<span className="font-mono text-xs opacity-90">{counts.get(c) ?? 0}</span>
            </button>
          );
        })}
        <label className="relative ml-auto flex min-w-48 flex-1 items-center sm:max-w-64">
          <Search
            size={15}
            aria-hidden
            className="pointer-events-none absolute left-2.5 text-ink-3"
          />
          <input
            value={filterText}
            onChange={(event) => setFilterText(event.target.value)}
            placeholder="Search type or lexeme"
            aria-label="Search tokens by type or lexeme"
            className="h-8 w-full rounded-lg border border-line bg-raised pr-8 pl-8 text-[13px] text-ink placeholder:text-ink-3 focus-visible:border-sky-400/60 focus-visible:outline-none"
          />
          {filterText !== "" && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setFilterText("")}
              className="absolute right-1.5 rounded p-0.5 text-ink-3 hover:text-ink"
            >
              <X size={14} aria-hidden />
            </button>
          )}
        </label>
      </div>

      <table className="w-full border-separate border-spacing-0 text-sm">
        <thead className="sticky top-0 z-10 bg-panel/95 text-left backdrop-blur">
          <tr>
            {(["index", "type", "lexeme", "line"] as const).map((key) => (
              <th
                key={key}
                aria-sort={key === sortKey ? (ascending ? "ascending" : "descending") : undefined}
                className="border-y border-line px-4 py-2 text-xs font-semibold tracking-wider text-ink-3 uppercase"
              >
                <button
                  type="button"
                  onClick={() => sortBy(key)}
                  className="inline-flex items-center gap-1 uppercase hover:text-ink"
                >
                  {COLUMN_TITLES[key]}
                  {key === sortKey &&
                    (ascending ? (
                      <ArrowUp size={12} aria-label="ascending" />
                    ) : (
                      <ArrowDown size={12} aria-label="descending" />
                    ))}
                </button>
              </th>
            ))}
            <th className="border-y border-line px-4 py-2 text-xs font-semibold tracking-wider text-ink-3 uppercase">
              Column
            </th>
          </tr>
        </thead>
        <tbody className="font-mono">
          {visible.slice(0, limit).map((row, i) => {
            const isError = row.category === "error";
            const isSelected = row.index === selected;
            return (
              <tr
                key={row.index}
                aria-selected={isSelected}
                className={`h-9 cursor-pointer transition-colors duration-100 ${
                  isSelected
                    ? "bg-sky-400/15 shadow-[inset_3px_0_0_var(--focus)]"
                    : isError
                      ? "bg-err/10 shadow-[inset_3px_0_0_var(--color-err)] hover:bg-err/15"
                      : i % 2 === 1
                        ? "bg-ink/[0.025] hover:bg-raised"
                        : "hover:bg-raised"
                }`}
                onMouseEnter={() => onHoverLine(row.line)}
                onMouseLeave={() => onHoverLine(null)}
                onClick={() => {
                  setSelected(row.index);
                  onJumpTo(row.line, row.column);
                }}
              >
                <td className="px-4 text-xs text-ink-3">{row.index}</td>
                <td className="px-4">
                  <Badge color={CATEGORY_COLORS[row.category]} title={row.category}>
                    {row.type}
                  </Badge>
                </td>
                <td className={`px-4 ${isError ? "text-err" : "text-ink"}`}>
                  {row.type === "EOF" ? "<EOF>" : row.lexeme}
                </td>
                <td className="px-4 text-ink-2">{row.line}</td>
                <td className="px-4 text-ink-2">{row.column}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {visible.length === 0 && (
        <p className="px-4 py-6 text-center text-sm text-ink-3">
          No tokens match the current filter.
        </p>
      )}
      <ShowMore
        shown={Math.min(limit, visible.length)}
        total={visible.length}
        onShowMore={() => setLimit(limit + PAGE_SIZE)}
      />

      {errorCount > 0 && (
        <>
          <SectionTitle>Lexical errors</SectionTitle>
          <DiagnosticList
            diagnostics={result.lexicalErrors}
            emptyMessage=""
            onHoverLine={onHoverLine}
            onJumpTo={onJumpTo}
          />
        </>
      )}
    </div>
  );
}
