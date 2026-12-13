/**
 * Pill switch for the language mode: Mini | C | C++ | Java.
 * A WAI-ARIA radio group: ArrowLeft/ArrowRight move the choice.
 */
import { useRef, type KeyboardEvent } from "react";
import { LANGUAGE_INFO, LANGUAGES, type Language } from "../compiler";

interface LanguageSwitchProps {
  value: Language;
  onChange: (language: Language) => void;
}

/** One pill per language mode; the selected pill is filled. */
export default function LanguageSwitch({ value, onChange }: LanguageSwitchProps) {
  const groupRef = useRef<HTMLDivElement>(null);

  /** Arrow keys select the previous or next mode and move the focus to it. */
  const onKeyDown = (event: KeyboardEvent) => {
    const steps: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1 };
    const step = steps[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const index = (LANGUAGES.indexOf(value) + step + LANGUAGES.length) % LANGUAGES.length;
    const next = LANGUAGES[index];
    onChange(next);
    groupRef.current?.querySelector<HTMLElement>(`[data-language="${next}"]`)?.focus();
  };

  return (
    <div
      ref={groupRef}
      role="radiogroup"
      aria-label="Language"
      onKeyDown={onKeyDown}
      className="inline-flex h-9 items-center gap-0.5 rounded-full border border-line bg-raised p-0.5"
    >
      {LANGUAGES.map((language) => {
        const selected = language === value;
        return (
          <button
            key={language}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            data-language={language}
            onClick={() => onChange(language)}
            className={`h-full rounded-full px-3.5 text-[13px] font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-400 ${
              selected
                ? "bg-gradient-to-r from-indigo-500 to-cyan-500 text-white shadow-[var(--glow-primary)]"
                : "text-ink-2 hover:bg-panel hover:text-ink"
            }`}
          >
            {LANGUAGE_INFO[language].displayName}
          </button>
        );
      })}
    </div>
  );
}
