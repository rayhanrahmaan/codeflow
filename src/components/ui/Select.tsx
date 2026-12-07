/**
 * Custom grouped dropdown (listbox popover). Each group has a colored dot,
 * each option a description line. Keyboard: ArrowUp/ArrowDown move, Enter
 * selects, Esc closes, Home/End jump; a click outside closes it.
 */
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Check, ChevronDown } from "lucide-react";

/** One choice in a {@link Select}. */
export interface SelectOption {
  value: string;
  label: string;
  description?: string;
}

/** A labelled group of options; `color` tints the group's dot. */
export interface SelectGroup {
  label: string;
  color: string;
  options: readonly SelectOption[];
}

/** Props for {@link Select}. */
export interface SelectProps {
  value: string;
  groups: readonly SelectGroup[];
  onChange: (value: string) => void;
  /** Accessible name of the control. */
  ariaLabel: string;
  className?: string;
}

interface FlatOption extends SelectOption {
  color: string;
}

/** A grouped dropdown with keyboard support. */
export default function Select({
  value,
  groups,
  onChange,
  ariaLabel,
  className = "",
}: SelectProps) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const baseId = useId();

  const flat: FlatOption[] = groups.flatMap((group) =>
    group.options.map((option) => ({ ...option, color: group.color })),
  );
  const groupOffsets = groups.map((_, groupIndex) =>
    groups.slice(0, groupIndex).reduce((total, group) => total + group.options.length, 0),
  );
  const selected = flat.find((option) => option.value === value);
  const optionId = (index: number) => `${baseId}-opt-${index}`;

  // Close when clicking anywhere outside the component.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (rootRef.current !== null && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  // Keep the active option visible while navigating with the keyboard.
  useEffect(() => {
    if (!open) return;
    document.getElementById(optionId(activeIndex))?.scrollIntoView({ block: "nearest" });
  });

  const openList = () => {
    setActiveIndex(
      Math.max(
        0,
        flat.findIndex((option) => option.value === value),
      ),
    );
    setOpen(true);
  };

  const choose = (index: number) => {
    const option = flat[index];
    if (option !== undefined) onChange(option.value);
    setOpen(false);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(event.key)) {
        event.preventDefault();
        openList();
      }
      return;
    }
    const moves: Record<string, number> = {
      ArrowDown: Math.min(flat.length - 1, activeIndex + 1),
      ArrowUp: Math.max(0, activeIndex - 1),
      Home: 0,
      End: flat.length - 1,
    };
    if (event.key in moves) {
      event.preventDefault();
      setActiveIndex(moves[event.key] ?? 0);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      choose(activeIndex);
    } else if (event.key === "Escape" || event.key === "Tab") {
      if (event.key === "Escape") event.preventDefault();
      setOpen(false);
    }
  };

  return (
    <div ref={rootRef} className={`relative ${className}`} onKeyDown={onKeyDown}>
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-activedescendant={open ? optionId(activeIndex) : undefined}
        onClick={() => (open ? setOpen(false) : openList())}
        className="flex h-9 w-full items-center gap-2 rounded-lg border border-line bg-raised px-3 text-left text-sm text-ink transition-colors duration-150 hover:border-line-strong focus-visible:outline-2 focus-visible:outline-sky-400"
      >
        <span
          aria-hidden
          className="h-2 w-2 shrink-0 rounded-full"
          style={{ backgroundColor: selected?.color }}
        />
        <span className="min-w-0 flex-1 truncate">{selected?.label ?? "Select…"}</span>
        <ChevronDown
          size={16}
          aria-hidden
          className={`shrink-0 text-ink-3 transition-transform duration-150 ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open && (
        <ul
          role="listbox"
          aria-label={ariaLabel}
          className="absolute top-full left-0 z-50 mt-1.5 max-h-[70vh] w-[min(26rem,90vw)] animate-pop-in overflow-y-auto rounded-xl border border-line-strong bg-raised p-1.5 shadow-2xl shadow-black/60 light:shadow-lg light:shadow-slate-900/10"
        >
          {groups.map((group, groupIndex) => (
            <li key={group.label} role="presentation">
              <div className="flex items-center gap-2 px-2.5 pt-2 pb-1 text-xs font-semibold tracking-wider text-ink-3 uppercase">
                <span
                  aria-hidden
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: group.color }}
                />
                {group.label}
              </div>
              <ul role="presentation">
                {group.options.map((option, optionIndex) => {
                  const index = (groupOffsets[groupIndex] ?? 0) + optionIndex;
                  const isActive = index === activeIndex;
                  const isSelected = option.value === value;
                  return (
                    <li
                      key={option.value}
                      id={optionId(index)}
                      role="option"
                      aria-selected={isSelected}
                      onPointerEnter={() => setActiveIndex(index)}
                      onClick={() => choose(index)}
                      className={`flex cursor-pointer items-start gap-2 rounded-lg px-2.5 py-2 transition-colors duration-100 ${
                        isActive ? "bg-hover" : ""
                      }`}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm text-ink">{option.label}</span>
                        {option.description !== undefined && (
                          <span className="mt-0.5 line-clamp-2 block text-xs text-ink-3">
                            {option.description}
                          </span>
                        )}
                      </span>
                      {isSelected && (
                        <Check size={16} aria-hidden className="mt-0.5 shrink-0 text-ok" />
                      )}
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
