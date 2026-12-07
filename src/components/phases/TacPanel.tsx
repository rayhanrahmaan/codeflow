/**
 * Phase 6 panel: the numbered TAC listing ("001  t1 = b * 2"), with labels
 * outdented, the source line of each instruction, hover-to-highlight, and
 * "Copy TAC" / "Download .tac". If TAC was skipped, the reason is shown.
 */
import { useState } from "react";
import { formatTacInstruction, printTac, type CompilationResult } from "../../compiler";
import type { SourceLinkProps } from "../uiTypes";
import { ExportButtons, LineBadge, ShowMore, StatusBanner } from "./PanelParts";
import { PAGE_SIZE } from "./panelUtils";

interface TacPanelProps extends SourceLinkProps {
  result: CompilationResult;
}

export default function TacPanel({ result, onHoverLine, onJumpTo }: TacPanelProps) {
  const [limit, setLimit] = useState(PAGE_SIZE);
  const tac = result.tac;

  if (tac === null) {
    return (
      <StatusBanner tone="muted">
        ⏭ {result.tacSkippedReason ?? "TAC generation skipped."} Fix the errors to see the
        three-address code.
      </StatusBanner>
    );
  }

  // Every operator result goes into a fresh temporary, so temporaries = operator instructions.
  const temporaries = new Set(
    tac.flatMap((i) => (i.kind === "BinaryOp" || i.kind === "UnaryOp" ? [i.target] : [])),
  );
  const labels = tac.filter((i) => i.kind === "Label").length;

  return (
    <div>
      <StatusBanner tone="ok">
        ✅ {tac.length} instruction(s), {temporaries.size} temporaries, {labels} label(s).
      </StatusBanner>
      <div className="flex gap-2 px-3 pb-2">
        <ExportButtons text={printTac(tac) + "\n"} fileName="program.tac" label="TAC" />
      </div>
      {tac.length === 0 ? (
        <p className="px-3 text-sm text-ink-2">The program produces no instructions.</p>
      ) : (
        <ol className="font-mono text-sm">
          {tac.slice(0, limit).map((instruction, index) => {
            const isLabel = instruction.kind === "Label";
            return (
              <li
                key={index}
                className="flex cursor-pointer items-center gap-3 px-3 hover:bg-raised"
                onMouseEnter={() => onHoverLine(instruction.sourceLine)}
                onMouseLeave={() => onHoverLine(null)}
                onClick={() => onJumpTo(instruction.sourceLine, 1)}
              >
                <span className="w-8 text-right text-xs text-ink-3">
                  {String(index + 1).padStart(3, "0")}
                </span>
                <span
                  className={`flex-1 whitespace-pre ${isLabel ? "text-amber-300" : "pl-6 text-ink"}`}
                >
                  {formatTacInstruction(instruction)}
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
