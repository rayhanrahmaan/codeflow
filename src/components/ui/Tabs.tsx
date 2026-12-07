/**
 * Tab strip with icons and a sliding underline in the active tab's color.
 * ArrowLeft/ArrowRight/Home/End move between tabs (WAI-ARIA tabs pattern).
 */
import { useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from "react";
import { glow } from "./uiClasses";

/** One tab in a {@link Tabs} strip. */
export interface TabItem<Id extends string> {
  id: Id;
  label: string;
  icon?: ReactNode;
  /** Color of the underline and the icon when active. */
  accent: string;
  /** Small count shown after the label (e.g. errors); hidden when 0 or undefined. */
  count?: number;
  /** Color of the count badge. */
  countColor?: string;
}

/** Props for {@link Tabs}. */
export interface TabsProps<Id extends string> {
  items: readonly TabItem<Id>[];
  active: Id;
  onChange: (id: Id) => void;
  ariaLabel: string;
  /** Prefix for tab/panel element ids, so panels can use aria-labelledby. */
  idPrefix: string;
}

/** A horizontal tab strip. Render the matching panel with id `${idPrefix}-panel`. */
export default function Tabs<Id extends string>({
  items,
  active,
  onChange,
  ariaLabel,
  idPrefix,
}: TabsProps<Id>) {
  const listRef = useRef<HTMLDivElement>(null);
  const underlineRef = useRef<HTMLSpanElement>(null);
  const activeItem = items.find((item) => item.id === active);

  // Move the underline under the active tab. Done by writing styles directly
  // (no React state), and again whenever the strip is resized.
  useLayoutEffect(() => {
    const list = listRef.current;
    const underline = underlineRef.current;
    if (list === null || underline === null) return;
    const place = () => {
      const tab = list.querySelector<HTMLElement>(`[data-tab-id="${active}"]`);
      if (tab === null) return;
      underline.style.width = `${tab.offsetWidth}px`;
      underline.style.transform = `translateX(${tab.offsetLeft}px)`;
      tab.scrollIntoView({ block: "nearest", inline: "nearest" });
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(list);
    return () => observer.disconnect();
  }, [active]);

  const onKeyDown = (event: KeyboardEvent) => {
    const index = items.findIndex((item) => item.id === active);
    const targets: Record<string, number> = {
      ArrowRight: (index + 1) % items.length,
      ArrowLeft: (index - 1 + items.length) % items.length,
      Home: 0,
      End: items.length - 1,
    };
    const target = targets[event.key];
    const item = target === undefined ? undefined : items[target];
    if (item === undefined) return;
    event.preventDefault();
    onChange(item.id);
    listRef.current?.querySelector<HTMLElement>(`[data-tab-id="${item.id}"]`)?.focus();
  };

  return (
    <div
      ref={listRef}
      role="tablist"
      aria-label={ariaLabel}
      onKeyDown={onKeyDown}
      className="relative flex shrink-0 overflow-x-auto border-b border-line"
    >
      {items.map((item) => {
        const isActive = item.id === active;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            id={`${idPrefix}-tab-${item.id}`}
            data-tab-id={item.id}
            aria-selected={isActive}
            aria-controls={`${idPrefix}-panel`}
            tabIndex={isActive ? 0 : -1}
            onClick={() => onChange(item.id)}
            className={`flex h-11 shrink-0 items-center gap-2 px-3.5 text-sm font-medium whitespace-nowrap transition-colors duration-150 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-sky-400 ${
              isActive ? "text-ink" : "text-ink-3 hover:text-ink-2"
            }`}
          >
            <span style={{ color: isActive ? item.accent : undefined }} className="flex">
              {item.icon}
            </span>
            {item.label}
            {item.count !== undefined && item.count > 0 && (
              <span
                className="rounded-full px-1.5 text-xs leading-5 font-semibold text-on-accent"
                style={{ backgroundColor: item.countColor ?? item.accent }}
              >
                {item.count}
              </span>
            )}
          </button>
        );
      })}
      <span
        ref={underlineRef}
        aria-hidden
        className="pointer-events-none absolute bottom-0 left-0 h-0.5 rounded-full transition-all duration-200 ease-out"
        style={{
          background: activeItem?.accent,
          boxShadow: glow(activeItem?.accent ?? "transparent", 12, 0),
        }}
      />
    </div>
  );
}
