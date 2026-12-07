/**
 * Phase 6 panel: the numbered TAC listing ("001  t1 = b * 2"). Labels are
 * outdented and colored, `goto`/`ifFalse` amber, temporaries cyan; each row
 * shows its source line. Hovering a row highlights that source line (and the
 * other instructions from the same line). "Copy TAC" / "Download .tac"
 * export it. If TAC was skipped, the reason is shown.
 */
import { useState } from "react";
import { Binary } from "lucide-react";
import { formatTacInstruction, printTac, type CompilationResult } from "../../compiler";
import EmptyState from "../ui/EmptyState";
import type { SourceLinkProps } from "../uiTypes";
import { ExportButtons, LineBadge, PanelHeader, ShowMore, StatusBanner } from "./PanelParts";
import { PAGE_SIZE } from "./panelUtils";

interface TacPanelProps extends SourceLinkProps {
  result: CompilationResult;
}

/** True for "t1", "t2", ...: the generator's temporaries. */
function isTemporary(word: string): boolean {
  return (
    word.length > 1 && word[0] === "t" && [...word.slice(1)].every((c) => c >= "0" && c <= "9")
  );
}

/** Color of one word of a formatted instruction. */
function wordColor(word: string): string {
  if (word === "goto" || word === "ifFalse") return "var(--color-warn)";
  if (word === "print") return "var(--color-parser)";
  if (word === "true" || word === "false") return "var(--tok-boolean)";
  if (isTemporary(word)) return "var(--color-lexer)";
  if (word.length > 1 && word[0] === "L" && word[1] >= "0" && word[1] <= "9") {
    return "var(--color-tac-end)";
  }
  if (word[0] >= "0" && word[0] <= "9") return "var(--tok-literal)";
  if (!/[A-Za-z0-9_]/.test(word)) return "var(--tok-operator)";
  return "var(--color-ink)";
}

/** The TAC tab. */
export default function TacPanel({ result, onHoverLine, onJumpTo }: TacPanelProps) {
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [hoveredLine, setHoveredLine] = useState<number | null>(null);
  const tac = result.tac;

  if (tac === null) {
    return (
      <div>
        <PanelHeader tab="tac" title="Three-Address Code" />
        <EmptyState
          icon={<Binary size={26} aria-hidden />}
          title="TAC generation skipped"
          accent="var(--color-tac)"
          description={
            <>
              {result.tacSkippedReason ?? "TAC generation skipped."} Fix the errors to see the
              three-address code.
            </>
          }
        />
      </div>
    );
  }

  // Every operator result goes into a fresh temporary, so temporaries = operator instructions.
  const temporaries = new Set(
    tac.flatMap((i) => (i.kind === "BinaryOp" || i.kind === "UnaryOp" ? [i.target] : [])),
  );
  const labels = tac.filter((i) => i.kind === "Label").length;
  const hover = (line: number | null) => {
    setHoveredLine(line);
    onHoverLine(line);
  };

  return (
    <div>
      <PanelHeader
        tab="tac"
        title="Three-Address Code"
        actions={<ExportButtons text={printTac(tac) + "\n"} fileName="program.tac" label="TAC" />}
      />
      <StatusBanner tone="ok">
        {tac.length} instruction(s), {temporaries.size} temporaries, {labels} label(s).
      </StatusBanner>
      {tac.length === 0 ? (
        <p className="px-4 text-sm text-ink-2">The program produces no instructions.</p>
      ) : (
        <ol className="mx-4 mb-4 overflow-hidden rounded-xl border border-line bg-raised/40 py-1.5 font-mono text-[14px]">
          {tac.slice(0, limit).map((instruction, index) => {
            const isLabel = instruction.kind === "Label";
            const sameLine = hoveredLine === instruction.sourceLine;
            return (
              <li
                key={index}
                className={`flex h-8 cursor-pointer items-center gap-3 px-3 transition-colors duration-100 ${
                  sameLine ? "bg-tac/10" : "hover:bg-raised"
                }`}
                style={{ boxShadow: sameLine ? "inset 3px 0 0 var(--color-tac)" : undefined }}
                onMouseEnter={() => hover(instruction.sourceLine)}
                onMouseLeave={() => hover(null)}
                onClick={() => onJumpTo(instruction.sourceLine, 1)}
              >
                <span className="w-8 shrink-0 text-right text-xs text-ink-3 select-none">
                  {String(index + 1).padStart(3, "0")}
                </span>
                <span
                  className={`min-w-0 flex-1 truncate whitespace-pre ${isLabel ? "font-semibold" : "pl-8"}`}
                >
                  {isLabel ? (
                    <span style={{ color: "var(--color-tac-end)" }}>
                      {formatTacInstruction(instruction)}
                    </span>
                  ) : (
                    formatTacInstruction(instruction)
                      .split(" ")
                      .map((word, position) => (
                        <span key={position} style={{ color: wordColor(word) }}>
                          {position > 0 ? " " : ""}
                          {word}
                        </span>
                      ))
                  )}
                </span>
                <LineBadge line={instruction.sourceLine} />
              </li>
            );
          })}
        </ol>
      )}
      <ShowMore
        shown={Math.min(limit, tac.length)}
        total={tac.length}
        onShowMore={() => setLimit(limit + PAGE_SIZE)}
      />
    </div>
  );
}
