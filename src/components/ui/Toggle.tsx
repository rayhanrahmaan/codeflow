/** Accessible on/off switch (role="switch"). */

/** Props for {@link Toggle}. */
export interface ToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Visible label next to the switch. */
  label: string;
  title?: string;
}

/** A sliding switch with a label; Space/Enter toggle it like a button. */
export default function Toggle({ checked, onChange, label, title }: ToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      title={title}
      onClick={() => onChange(!checked)}
      className="group inline-flex h-9 items-center gap-2 rounded-lg px-1.5 text-sm text-ink-2 transition-colors duration-150 select-none hover:text-ink focus-visible:outline-2 focus-visible:outline-sky-400"
    >
      <span
        aria-hidden
        className={`relative h-5 w-9 rounded-full border transition-colors duration-200 ${
          checked ? "border-emerald-400/60 bg-emerald-400/80" : "border-line-strong bg-raised"
        }`}
      >
        <span
          className={`absolute top-0.5 left-0.5 h-3.5 w-3.5 rounded-full bg-white shadow transition-transform duration-200 ${
            checked ? "translate-x-4" : "translate-x-0"
          }`}
        />
      </span>
      {label}
    </button>
  );
}
