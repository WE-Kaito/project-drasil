import type { IconDefinition } from '@fortawesome/fontawesome-svg-core';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useRef, type KeyboardEvent, type ReactElement } from 'react';
import { cn } from '@/lib/utils';
import { SEGMENT_PILL, SEGMENT_TEXT, SEGMENT_TRACK } from './segmentedStyles';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  /**
   * A Font Awesome icon, or a ready icon element (e.g. a `SplitIcon`); an element sizes itself
   * (`text-xs`, like the Font Awesome icons here).
   */
  icon: IconDefinition | ReactElement;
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
 * segment), Arrow Left / Right (and Home / End) move and select at once. Track, pill and text
 * come from `segmentedStyles` (shared with the two-state `SegmentedSwitch`); the pill does not
 * slide here, it fades between segments. Dumb: value in, `onChange` out.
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
      className={cn('inline-flex items-center gap-0.5', SEGMENT_TRACK, className)}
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
              'flex h-full cursor-pointer items-center rounded-full outline-none',
              SEGMENT_TEXT,
              'text-neutral-400 transition-[color,background-color,box-shadow] duration-200 ease-out hover:text-neutral-100 motion-reduce:transition-none',
              'focus-visible:ring-2 focus-visible:ring-sky-300',
              'aria-selected:text-[ghostwhite]',
              selected && SEGMENT_PILL,
            )}
          >
            {'iconName' in option.icon ? (
              <FontAwesomeIcon icon={option.icon} aria-hidden className="text-xs" />
            ) : (
              option.icon
            )}
            <span className={cn(compact && 'max-sm:hidden')}>{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}
