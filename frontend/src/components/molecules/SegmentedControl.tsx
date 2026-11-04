import type { IconDefinition } from '@fortawesome/fontawesome-svg-core';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useRef, type KeyboardEvent } from 'react';
import { cn } from '@/lib/utils';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  icon: IconDefinition;
  /** `id` of the tab panel this segment shows (`aria-controls`). */
  panelId?: string;
}

export interface SegmentedControlProps<T extends string> {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Accessible name of the tab list. */
  label: string;
  /** Hide the text labels below `sm` (icons and accessible names stay). */
  compact?: boolean;
  className?: string;
}

/**
 * Glass segmented switch between views, as a WAI-ARIA tab list: one tab stop (the selected
 * segment), Arrow Left / Right (and Home / End) move and select at once. The track uses the
 * `ViewToggle` track surface without backdrop blur (it sits on a glass bar); the selected segment
 * is a light pill with the `--glass-glow` inner glow. Dumb: value in, `onChange` out.
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  label,
  compact = false,
  className,
}: SegmentedControlProps<T>) {
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const current = options.findIndex((o) => o.value === value);
    const last = options.length - 1;
    const next =
      event.key === 'ArrowRight'
        ? current >= last
          ? 0
          : current + 1
        : event.key === 'ArrowLeft'
          ? current <= 0
            ? last
            : current - 1
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? last
              : null;
    if (next === null) return;
    event.preventDefault();
    onChange(options[next]!.value);
    tabs.current[next]?.focus();
  };

  return (
    <div
      role="tablist"
      aria-label={label}
      onKeyDown={onKeyDown}
      className={cn(
        'inline-flex h-9 items-center gap-0.5 rounded-full border p-0.5',
        'border-[color:var(--glass-border)] bg-[color:var(--glass-tint)] bg-[image:var(--glass-gradient)] saturate-[var(--glass-saturate)]',
        'shadow-[inset_0_1px_4px_rgba(0,0,0,0.35)]',
        className,
      )}
    >
      {options.map((option, i) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            ref={(el) => {
              tabs.current[i] = el;
            }}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={option.panelId}
            aria-label={compact ? option.label : undefined}
            tabIndex={selected ? 0 : -1}
            onClick={() => {
              if (!selected) onChange(option.value);
            }}
            className={cn(
              'flex h-full cursor-pointer items-center gap-2 rounded-full px-3 text-sm font-medium outline-none select-none',
              'text-neutral-400 transition-[color,background-color,box-shadow] duration-200 ease-out hover:text-neutral-100 motion-reduce:transition-none',
              'focus-visible:ring-2 focus-visible:ring-sky-300',
              'aria-selected:bg-white/15 aria-selected:text-[ghostwhite] aria-selected:shadow-[inset_0_0_10px_0_var(--glass-glow),0_0_0_1px_var(--glass-border)]',
            )}
          >
            <FontAwesomeIcon icon={option.icon} aria-hidden className="text-xs" />
            <span className={cn(compact && 'max-sm:hidden')}>{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}
