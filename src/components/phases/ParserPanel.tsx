/**
 * Phase 2 panel: syntax status, the syntax errors with recovery notes, the
 * colored parse trace, and a drawer with the grammar (taken from
 * docs/grammar.md so it always matches the documentation).
 */
import { useState } from "react";
import { BookOpen, RotateCw, X } from "lucide-react";
import type { CompilationResult } from "../../compiler";
import grammarMarkdown from "../../../docs/grammar.md?raw";
import DiagnosticList from "../DiagnosticList";
import IconButton from "../ui/IconButton";
import type { SourceLinkProps } from "../uiTypes";
import ParseTrace from "./ParseTrace";
import { PanelHeader, SectionTitle, StatusBanner, ToolButton } from "./PanelParts";
import { firstCodeBlock } from "./panelUtils";

interface ParserPanelProps extends SourceLinkProps {
  result: CompilationResult;
}

const GRAMMAR = firstCodeBlock(grammarMarkdown);

/** The Parser tab. */
export default function ParserPanel({ result, onHoverLine, onJumpTo }: ParserPanelProps) {
  const [showGrammar, setShowGrammar] = useState(false);
  const trace = result.parseTrace;
  const recoveries = trace.filter((entry) => entry.action === "recover");
  const errorCount = result.syntaxErrors.length;

  return (
    <div className="flex min-h-full">
      <div className="min-w-0 flex-1">
        <PanelHeader
          tab="parser"
          title="Parser"
          actions={
            <ToolButton
              onClick={() => setShowGrammar(!showGrammar)}
              active={showGrammar}
              icon={<BookOpen size={14} aria-hidden />}
              title="Show the grammar from docs/grammar.md"
            >
              Grammar
            </ToolButton>
          }
        />
        {errorCount === 0 ? (
          <StatusBanner tone="ok">Syntax valid: the program conforms to the grammar.</StatusBanner>
        ) : (
          <StatusBanner tone="error">
            {errorCount} syntax error(s). Panic-mode recovery continued after each one.
          </StatusBanner>
        )}

        {errorCount > 0 && (
          <>
            <SectionTitle>Syntax errors</SectionTitle>
            <DiagnosticList
              diagnostics={result.syntaxErrors}
              emptyMessage=""
              onHoverLine={onHoverLine}
              onJumpTo={onJumpTo}
            />
            <SectionTitle>Recovery</SectionTitle>
            <ul className="space-y-1.5 px-4">
              {recoveries.map((entry, index) => (
                <li
                  key={index}
                  className="flex cursor-pointer items-center gap-2 rounded-lg border border-warn/30 bg-warn/10 px-3 py-1.5 font-mono text-[13px] text-warn hover:bg-warn/15"
                  onMouseEnter={() => onHoverLine(entry.line)}
                  onMouseLeave={() => onHoverLine(null)}
                  onClick={() => onJumpTo(entry.line, 1)}
                >
                  <RotateCw size={14} aria-hidden className="shrink-0" />
                  <span>
                    Line {entry.line}: {entry.message}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}

        <SectionTitle>
          Parse trace ({trace.length} steps{result.parseTraceTruncated ? ", truncated" : ""})
        </SectionTitle>
        <ParseTrace
          trace={trace}
          truncated={result.parseTraceTruncated}
          onHoverLine={onHoverLine}
          onJumpTo={onJumpTo}
        />
      </div>

      {showGrammar && (
        <aside
          className="sticky top-0 max-h-full w-80 shrink-0 animate-fade-in self-start overflow-auto border-l border-line bg-raised"
          aria-label="Grammar"
        >
          <div className="flex items-center gap-2 border-b border-line px-4 py-2">
            <BookOpen size={15} aria-hidden className="text-parser" />
            <p className="flex-1 text-[13px] font-semibold text-ink">Grammar (EBNF)</p>
            <IconButton
              label="Close grammar"
              icon={<X size={14} aria-hidden />}
              onClick={() => setShowGrammar(false)}
            />
          </div>
          <p className="px-4 pt-2 text-xs text-ink-3">From docs/grammar.md</p>
          <pre className="overflow-auto px-4 py-3 font-mono text-xs leading-relaxed text-ink-2">
            {GRAMMAR}
          </pre>
        </aside>
      )}
    </div>
  );
}
