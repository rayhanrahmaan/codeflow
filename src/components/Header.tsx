/** Top bar: title, sample selector, compile controls, and the team name. */
import { COURSE, PROJECT_TITLE, TEAM_NAME } from "../config";
import { SAMPLE_GROUPS, SAMPLES, type SampleProgram } from "../samples";

interface HeaderProps {
  selectedSample: SampleProgram;
  onSelectSample: (id: string) => void;
  onCompile: () => void;
  autoCompile: boolean;
  onToggleAutoCompile: (enabled: boolean) => void;
  onReset: () => void;
  /** True when the editor text changed since the last compile (auto-compile off). */
  isStale: boolean;
}

export default function Header(props: HeaderProps) {
  const { selectedSample, onSelectSample, onCompile, autoCompile, onToggleAutoCompile } = props;
  return (
    <header className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-slate-800 bg-slate-900 px-4 py-2">
      <div className="min-w-0">
        <h1 className="text-base font-semibold text-slate-100">{PROJECT_TITLE}</h1>
        <p className="text-xs text-slate-400">{COURSE}</p>
      </div>

      <div className="flex flex-1 flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-xs text-slate-400">
          Sample
          <select
            className="max-w-72 rounded border border-slate-700 bg-slate-800 px-2 py-1 text-sm text-slate-100"
            value={selectedSample.id}
            onChange={(event) => onSelectSample(event.target.value)}
            title={selectedSample.description}
          >
            {SAMPLE_GROUPS.map((group) => (
              <optgroup key={group.outcome} label={group.label}>
                {SAMPLES.filter((sample) => sample.expectedOutcome === group.outcome).map(
                  (sample) => (
                    <option key={sample.id} value={sample.id}>
                      {sample.title}
                    </option>
                  ),
                )}
              </optgroup>
            ))}
          </select>
        </label>

        <button
          type="button"
          onClick={onCompile}
          className="rounded bg-sky-600 px-3 py-1 text-sm font-medium text-white hover:bg-sky-500"
        >
          Compile
        </button>

        <label className="flex items-center gap-1 text-xs text-slate-300">
          <input
            type="checkbox"
            checked={autoCompile}
            onChange={(event) => onToggleAutoCompile(event.target.checked)}
          />
          Auto-compile
        </label>

        <button
          type="button"
          onClick={props.onReset}
          className="rounded border border-slate-700 px-3 py-1 text-sm text-slate-300 hover:bg-slate-800"
          title="Restore the selected sample's original source"
        >
          Reset
        </button>

        {props.isStale && <span className="text-xs text-amber-400">Edited since last compile</span>}
      </div>

      <div className="text-xs text-slate-400">{TEAM_NAME}</div>
      <p className="basis-full text-xs text-slate-500">{selectedSample.description}</p>
    </header>
  );
}
