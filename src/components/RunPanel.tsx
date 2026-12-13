/**
 * Run panel under the editor: the program's input (stdin box) and the
 * Output panel. The program itself is run by the compiler's VM
 * (`compile(source, language, { run: true, stdin })`); this component only
 * shows the RunResult.
 */
import { CircleAlert, CircleCheck, Keyboard, Play, SquareTerminal } from "lucide-react";
import { formatRuntimeError, type RunResult, type RuntimeError } from "../compiler";
import Button from "./ui/Button";

interface RunPanelProps {
  stdin: string;
  onChangeStdin: (stdin: string) => void;
  onRun: () => void;
  /** The last run, or null before the first run. */
  run: RunResult | null;
  /** True when the source or input changed since the last run. */
  isStale: boolean;
}

/** One line per error; line 0 means "not tied to a source line" (e.g. not run). */
function errorText(error: RuntimeError): string {
  return error.line > 0 ? formatRuntimeError(error) : error.message;
}

/** Short status shown in the Output header. */
function runStatus(run: RunResult | null): { text: string; failed: boolean } {
  if (run === null) return { text: "Not run yet: press Run", failed: false };
  if (run.errors.length > 0) return { text: "Stopped with an error", failed: true };
  return { text: `Finished: ${run.steps} instruction(s) executed`, failed: false };
}

/** The stdin box and the Output panel. */
export default function RunPanel({ stdin, onChangeStdin, onRun, run, isStale }: RunPanelProps) {
  const status = runStatus(run);
  return (
    <section
      aria-label="Run"
      className="mt-3 grid shrink-0 grid-cols-1 gap-3 rounded-xl border border-line bg-panel/95 p-3 backdrop-blur-md sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]"
    >
      <div className="flex min-w-0 flex-col gap-2">
        <div className="flex items-center gap-2">
          <label
            htmlFor="program-stdin"
            className="flex items-center gap-1.5 text-[13px] font-semibold text-ink-2"
          >
            <Keyboard size={15} aria-hidden className="text-sky-400" />
            Input (stdin)
          </label>
          <Button
            variant="success"
            size="sm"
            className="ml-auto"
            icon={<Play size={14} aria-hidden className="fill-current" />}
            onClick={onRun}
            title="Compile and run (Ctrl+Shift+Enter)"
          >
            Run
          </Button>
        </div>
        <textarea
          id="program-stdin"
          value={stdin}
          onChange={(event) => onChangeStdin(event.target.value)}
          spellCheck={false}
          placeholder="Values for scanf / cin / Scanner, separated by spaces or new lines"
          className="h-28 resize-none rounded-lg border border-line bg-raised px-2.5 py-2 font-mono text-[13px] text-ink placeholder:text-ink-3 focus-visible:outline-2 focus-visible:outline-sky-400"
        />
      </div>

      <div className="flex min-w-0 flex-col gap-2" aria-live="polite">
        <div className="flex items-center gap-2 text-[13px]">
          <span className="flex items-center gap-1.5 font-semibold text-ink-2">
            <SquareTerminal size={15} aria-hidden className="text-sky-400" />
            Output
          </span>
          <span className={`flex items-center gap-1 ${status.failed ? "text-err" : "text-ink-3"}`}>
            {run !== null &&
              (status.failed ? (
                <CircleAlert size={14} aria-hidden />
              ) : (
                <CircleCheck size={14} aria-hidden className="text-ok" />
              ))}
            {status.text}
          </span>
          {isStale && run !== null && (
            <span className="ml-auto rounded-md bg-warn/10 px-2 py-0.5 text-xs font-medium text-warn">
              Edited since last run
            </span>
          )}
        </div>
        <pre
          data-testid="program-output"
          className="h-28 overflow-auto rounded-lg border border-line bg-app/60 px-2.5 py-2 font-mono text-[13px] whitespace-pre-wrap text-ink"
        >
          {run?.stdout}
          {run?.errors.map((error) => (
            <span key={`${error.line}:${error.message}`} className="block text-err">
              {errorText(error)}
            </span>
          ))}
        </pre>
      </div>
    </section>
  );
}
