// Tabs with an underline that slides to the chosen tab (styles.css .tab-underline).
// Real ARIA tabs: arrow keys move between them, the panel is labelled by its tab.
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

export interface TabItem<V extends string> {
  value: V;
  label: string;
  icon?: ReactNode;
  /** A small count after the label, e.g. how many items the tab holds. */
  count?: number;
}

export function Tabs<V extends string>({
  label,
  items,
  value,
  onChange,
  stretch = false,
}: {
  label: string;
  items: TabItem<V>[];
  value: V;
  onChange: (value: V) => void;
  /** Tabs share the full width equally (profile), instead of sitting left-aligned. */
  stretch?: boolean;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const [bar, setBar] = useState({ left: 0, width: 0 });

  useLayoutEffect(() => {
    const measure = () => {
      const active = listRef.current?.querySelector<HTMLButtonElement>('[aria-selected="true"]');
      if (active) setBar({ left: active.offsetLeft, width: active.offsetWidth });
    };
    measure();
    window.addEventListener('resize', measure);
    return () => {
      window.removeEventListener('resize', measure);
    };
  }, [value, items.length]);

  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    const index = items.findIndex((item) => item.value === value);
    const step = event.key === 'ArrowRight' ? 1 : -1;
    const next = items[(index + step + items.length) % items.length];
    if (!next) return;
    event.preventDefault();
    onChange(next.value);
    listRef.current?.querySelector<HTMLButtonElement>(`[data-value="${next.value}"]`)?.focus();
  };

  return (
    <div
      ref={listRef}
      role="tablist"
      aria-label={label}
      onKeyDown={move}
      className={`relative flex border-b border-mist ${stretch ? '' : 'gap-6'}`}
    >
      {items.map((item) => {
        const selected = item.value === value;
        return (
          <button
            key={item.value}
            type="button"
            role="tab"
            id={`tab-${item.value}`}
            data-value={item.value}
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => {
              onChange(item.value);
            }}
            className={`flex min-h-12 items-center justify-center gap-2 font-semibold transition-colors ${
              stretch ? 'flex-1' : ''
            } ${selected ? 'text-frost' : 'text-haze hover:text-frost'}`}
          >
            {item.icon}
            {item.label}
            {item.count !== undefined ? (
              <span className="text-sm font-normal text-haze">{item.count}</span>
            ) : null}
          </button>
        );
      })}
      <span
        aria-hidden="true"
        className="tab-underline"
        style={{ width: bar.width, transform: `translateX(${String(bar.left)}px)` }}
      />
    </div>
  );
}
