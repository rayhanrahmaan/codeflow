/**
 * Sticky top bar: CodeFlow logo and title, language switch (Mini | C | C++ | Java),
 * the selected language's sample selector, Compile (Ctrl+Enter),
 * auto-compile switch, Reset, dark/light switch, random example, and the
 * author badge.
 */
import { Grid3x3, Moon, Play, RotateCcw, Shuffle, Sun, Users } from "lucide-react";
import { COURSE, PROJECT_TITLE, TEAM_NAME } from "../config";
import type { Language } from "../compiler";
import {
  ALL_SAMPLE_GROUPS,
  LANGUAGE_SAMPLES,
  type ExpectedOutcome,
  type SampleProgram,
} from "../samples";
import LanguageSwitch from "./LanguageSwitch";
import Button from "./ui/Button";
import IconButton from "./ui/IconButton";
import Select, { type SelectGroup } from "./ui/Select";
import Toggle from "./ui/Toggle";
import type { Theme } from "./theme";

interface HeaderProps {
  language: Language;
  onSelectLanguage: (language: Language) => void;
  selectedSample: SampleProgram;
  onSelectSample: (id: string) => void;
  onCompile: () => void;
  autoCompile: boolean;
  onToggleAutoCompile: (enabled: boolean) => void;
  onReset: () => void;
  onRandomSample: () => void;
  theme: Theme;
  onToggleTheme: () => void;
  /** Background grid visible. */
  showGrid: boolean;
  onToggleGrid: () => void;
  /** True when the editor text changed since the last compile (auto-compile off). */
  isStale: boolean;
}

/**
 * The logo in public/. BASE_URL keeps it working when the site is served
 * under a sub-path (GitHub Pages: /mini-compiler-visualizer/).
 */
const LOGO_URL = `${import.meta.env.BASE_URL}logo.svg`;

/** Dot color of each sample group in the selector. */
const OUTCOME_COLORS: Record<ExpectedOutcome, string> = {
  valid: "var(--color-ok)",
  lexical: "var(--color-lexer)",
  syntax: "var(--color-parser)",
  semantic: "var(--color-semantic)",
  unsupported: "var(--color-warn)",
};

/** The selector groups of one language mode (groups without samples are left out). */
function sampleSelectGroups(language: Language): SelectGroup[] {
  const samples = LANGUAGE_SAMPLES[language];
  return ALL_SAMPLE_GROUPS.map((group) => ({
    label: group.label,
    color: OUTCOME_COLORS[group.outcome],
    options: samples
      .filter((sample) => sample.expectedOutcome === group.outcome)
      .map((sample) => ({
        value: sample.id,
        label: sample.title,
        description: sample.description,
      })),
  })).filter((group) => group.options.length > 0);
}

/** Selector groups for every mode, built once. */
const SAMPLE_SELECT_GROUPS: Record<Language, SelectGroup[]> = {
  mini: sampleSelectGroups("mini"),
  c: sampleSelectGroups("c"),
  cpp: sampleSelectGroups("cpp"),
  java: sampleSelectGroups("java"),
};

/** The dashboard header. */
export default function Header(props: HeaderProps) {
  const { selectedSample, autoCompile, isStale, language } = props;
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-app/70 backdrop-blur-[2px]">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3 px-5 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <img
            src={LOGO_URL}
            alt="CodeFlow logo"
            width={40}
            height={40}
            className="h-10 w-10 shrink-0 rounded-xl shadow-[var(--glow-primary)]"
          />
          <div className="min-w-0">
            <h1 className="truncate text-xl leading-tight font-bold text-ink">{PROJECT_TITLE}</h1>
            <p className="truncate text-[13px] text-ink-3">{COURSE}</p>
          </div>
        </div>

        <div className="flex flex-1 flex-wrap items-center gap-2 lg:justify-center">
          <LanguageSwitch value={language} onChange={props.onSelectLanguage} />
          <Select
            ariaLabel="Sample program"
            value={selectedSample.id}
            groups={SAMPLE_SELECT_GROUPS[language]}
            onChange={props.onSelectSample}
            className="w-64"
          />
          <IconButton
            label="Load a random example"
            icon={<Shuffle size={16} aria-hidden />}
            size="md"
            onClick={props.onRandomSample}
          />
          <Button
            variant="primary"
            icon={<Play size={16} aria-hidden className="fill-current" />}
            onClick={props.onCompile}
            title="Compile (Ctrl+Enter)"
          >
            Compile
            <kbd className="ml-1 rounded-md border border-white/25 bg-white/15 px-1.5 font-mono text-xs leading-5">
              Ctrl+Enter
            </kbd>
          </Button>
          <Toggle
            checked={autoCompile}
            onChange={props.onToggleAutoCompile}
            label="Auto-compile"
            title="Recompile 300 ms after you stop typing"
          />
          <Button
            variant="ghost"
            icon={<RotateCcw size={16} aria-hidden />}
            onClick={props.onReset}
            title="Restore the selected sample's original source"
          >
            Reset
          </Button>
          <IconButton
            label={props.theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            icon={
              props.theme === "dark" ? (
                <Sun size={16} aria-hidden />
              ) : (
                <Moon size={16} aria-hidden />
              )
            }
            size="md"
            onClick={props.onToggleTheme}
          />
          <IconButton
            label={props.showGrid ? "Hide background grid" : "Show background grid"}
            icon={<Grid3x3 size={16} aria-hidden />}
            size="md"
            aria-pressed={props.showGrid}
            style={props.showGrid ? { color: "var(--color-lexer)" } : undefined}
            onClick={props.onToggleGrid}
          />
          {isStale && (
            <span className="animate-fade-in rounded-md bg-warn/10 px-2 py-1 text-xs font-medium text-warn">
              Edited since last compile
            </span>
          )}
        </div>

        <span className="inline-flex items-center gap-2 rounded-full border border-line bg-raised px-3 py-1.5 text-[13px] font-medium text-ink-2">
          <Users size={15} aria-hidden className="text-sky-400" />
          {TEAM_NAME}
        </span>
      </div>
      <p className="truncate px-5 pb-2 text-[13px] text-ink-3">
        <span className="text-ink-2">{selectedSample.title}:</span> {selectedSample.description}
      </p>
    </header>
  );
}
