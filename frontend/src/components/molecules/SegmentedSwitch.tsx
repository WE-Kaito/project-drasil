import type { IconDefinition } from '@fortawesome/fontawesome-svg-core';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';
import { SEGMENT_PILL, SEGMENT_TEXT, SEGMENT_TRACK } from './segmentedStyles';

export type SegmentedSwitchProps = Omit<ComponentProps<'button'>, 'onChange' | 'role'> & {
  /** `true` = the second ("on") view. */
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  offLabel: string;
  onLabel: string;
  offIcon: IconDefinition;
  onIcon: IconDefinition;
  /** Hide the text labels below `sm` (icons and accessible name stay). */
  compact?: boolean;
};

/**
 * Two-state view switch in the `SegmentedControl` look (same track, pill and text), but one
 * control: the whole surface is a single `role="switch"` button (click / tap anywhere, Enter /
 * Space flip it; accessible name = the "on" label, `aria-checked` = whether it is shown). Two
 * equal segments; on a flip the pill slides over first (300 ms), only then the new label lights
 * up, the old one dims at once. `prefers-reduced-motion`: no slide, no delay. Dumb: native button
 * props spread.
 */
export function SegmentedSwitch({
  checked,
  onCheckedChange,
  offLabel,
  onLabel,
  offIcon,
  onIcon,
  compact = false,
  className,
  ...props
}: SegmentedSwitchProps) {
  const segment = (on: boolean, icon: IconDefinition, label: string) => {
    const active = on === checked;
    return (
      <span
        aria-hidden
        data-active={active}
        className={cn(
          'relative flex h-full items-center justify-center',
          SEGMENT_TEXT,
          'transition-colors ease-out motion-reduce:transition-none motion-reduce:delay-0',
          // Lights up once the pill has arrived; dims right away.
          active
            ? 'text-[ghostwhite] delay-300 duration-200'
            : 'text-neutral-400 delay-0 duration-150 group-hover:text-neutral-300',
        )}
      >
        <FontAwesomeIcon icon={icon} className="text-xs" />
        <span className={cn(compact && 'max-sm:hidden')}>{label}</span>
      </span>
    );
  };

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={onLabel}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        'group relative inline-grid cursor-pointer grid-cols-2 items-center',
        SEGMENT_TRACK,
        'outline-none focus-visible:ring-2 focus-visible:ring-sky-300',
        className,
      )}
      {...props}
    >
      <span
        aria-hidden
        data-testid="switch-pill"
        className={cn(
          'pointer-events-none absolute inset-y-0.5 left-0.5 w-[calc(50%-2px)]',
          SEGMENT_PILL,
          'transition-transform duration-300 ease-out motion-reduce:transition-none',
          checked && 'translate-x-full',
        )}
      />
      {segment(false, offIcon, offLabel)}
      {segment(true, onIcon, onLabel)}
    </button>
  );
}
