import {
  FloatingFocusManager,
  FloatingPortal,
  autoUpdate,
  flip,
  offset,
  shift,
  size,
  useClick,
  useDismiss,
  useFloating,
  useInteractions,
  useListNavigation,
  useRole,
  useTypeahead,
} from '@floating-ui/react';
import { faCheck, faChevronDown, faChevronUp } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useId, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { GlassPanel } from '../atoms/GlassPanel';

export interface GlassDropdownOption {
  value: string;
  label: string;
  /** A short second line under the label in the list (the trigger shows the label only). */
  description?: string;
  disabled?: boolean;
  /** A small mark before the label, in the list and in the trigger (e.g. the custom-card wrench). */
  icon?: ReactNode;
}

export interface GlassDropdownGroup {
  label: string;
  options: readonly GlassDropdownOption[];
}

export interface GlassDropdownProps {
  groups: readonly GlassDropdownGroup[];
  value: string;
  onChange: (value: string) => void;
  /** Accessible name of the trigger (combobox). */
  label: string;
  /** Trigger text while no option matches `value`. */
  placeholder?: string;
  disabled?: boolean;
  /** Styles the trigger pill (e.g. its width). */
  className?: string;
  /**
   * `pill` (default): the glass pill trigger. `bare`: no surface of its own, the trigger reads as
   * plain text (inherits font, size and colour from `className`) with a small chevron; for a
   * title that is itself the select. The popover opens left-aligned below it.
   * `sheen`: a glass bar (token gradient, a faint shine in both top corners, a diagonal sheen that sweeps across on
   * hover, glow on hover / focus) with the chevron in a small round chip on the right; clearly a
   * select, made to sit flush on top of a tile (shape and size from `className`). No backdrop
   * blur of its own (one glass layer per pixel). The popover opens left-aligned below it.
   */
  variant?: 'pill' | 'bare' | 'sheen';
  /**
   * `false`: the popover list has no backdrop blur and the dark tone, for a dropdown inside a glass
   * popover (the radio in the sound menu), whose list would otherwise be a second glass layer. Default `true`.
   */
  popoverBlur?: boolean;
}

/** The `sheen` bar's static shine in both top corners (also the lobby's Starter Matchups bar). */
export const SHEEN_CORNER_SHINE =
  'pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_0_0,rgba(255,255,255,0.3)_0,rgba(255,255,255,0)_26px),radial-gradient(circle_at_100%_0,rgba(255,255,255,0.3)_0,rgba(255,255,255,0)_26px)]';

/**
 * Standalone glass dropdown (forms keep the native `GlassSelect`): a glass pill trigger in the
 * `GlassInput` look with the current label and a chevron (down / up while open), and a glass
 * popover listbox with headed groups, positioned with Floating UI in a portal (flip / shift / at
 * least the trigger's width). Arrow keys move over the enabled options, Enter / Space choose,
 * typing jumps to a matching label, Escape and outside clicks close; focus returns to the
 * trigger. The trigger has no backdrop blur of its own (it sits on glass), the popover is the
 * glass layer over the page. Dumb: data in, `onChange` out.
 */
export function GlassDropdown({
  groups,
  value,
  onChange,
  label,
  placeholder = '',
  disabled = false,
  className,
  variant = 'pill',
  popoverBlur = true,
}: GlassDropdownProps) {
  const bare = variant === 'bare';
  const sheen = variant === 'sheen';
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const listRef = useRef<(HTMLElement | null)[]>([]);
  const baseId = useId();

  const flat = groups.flatMap((g) => g.options);
  /** Option labels by index for type-ahead, filled by the option refs. */
  const labelsRef = useRef<(string | null)[]>([]);
  const selectedIndex = flat.findIndex((o) => o.value === value);
  const current = selectedIndex >= 0 ? flat[selectedIndex]!.label : placeholder;
  const currentIcon = selectedIndex >= 0 ? flat[selectedIndex]!.icon : undefined;

  const { refs, floatingStyles, context } = useFloating({
    open,
    onOpenChange: setOpen,
    placement: bare || sheen ? 'bottom-start' : 'bottom',
    strategy: 'fixed',
    whileElementsMounted: autoUpdate,
    middleware: [
      offset(6),
      flip({ padding: 8 }),
      shift({ padding: 8 }),
      size({
        padding: 8,
        apply({ rects, availableHeight, elements }) {
          elements.floating.style.minWidth = `${rects.reference.width}px`;
          elements.floating.style.maxHeight = `${Math.min(availableHeight, 384)}px`;
        },
      }),
    ],
  });

  const choose = (index: number) => {
    const option = flat[index];
    if (!option || option.disabled) return;
    setOpen(false);
    if (option.value !== value) onChange(option.value);
  };

  const { getReferenceProps, getFloatingProps, getItemProps } = useInteractions([
    useClick(context, { enabled: !disabled }),
    useDismiss(context),
    useRole(context, { role: 'listbox' }),
    useListNavigation(context, {
      listRef,
      activeIndex,
      selectedIndex: selectedIndex >= 0 ? selectedIndex : null,
      onNavigate: setActiveIndex,
      loop: true,
      disabledIndices: flat.flatMap((o, i) => (o.disabled ? [i] : [])),
    }),
    useTypeahead(context, {
      listRef: labelsRef,
      activeIndex,
      selectedIndex: selectedIndex >= 0 ? selectedIndex : null,
      onMatch: (index) => (open ? setActiveIndex(index) : choose(index)),
    }),
  ]);

  let index = -1;
  return (
    <>
      <button
        type="button"
        ref={refs.setReference}
        aria-label={label}
        disabled={disabled}
        data-open={open}
        data-variant={variant}
        className={cn(
          sheen
            ? [
                'group relative flex h-10 min-w-0 cursor-pointer items-center justify-between gap-2 overflow-hidden rounded-xl pr-2 pl-3 text-left text-[ghostwhite] outline-none',
                'border border-[color:var(--glass-border)] bg-[color:var(--glass-tint)] bg-[image:var(--glass-gradient)]',
                'shadow-[inset_0_1.5px_1px_rgba(255,255,255,0.5),inset_0_0_14px_rgba(148,224,255,0.14),0_6px_18px_-8px_rgba(0,0,0,0.6)]',
                'transition-[border-color,box-shadow] duration-200 ease-out motion-reduce:transition-none',
                'enabled:hover:border-[color:var(--glass-border-glow)] enabled:hover:bg-[image:var(--glass-gradient-hover)] enabled:hover:shadow-[inset_0_1.5px_1px_rgba(255,255,255,0.6),inset_0_0_16px_rgba(148,224,255,0.22),0_0_16px_var(--glass-glow)]',
                'focus-visible:border-[color:var(--glass-border-glow)] focus-visible:shadow-[inset_0_1.5px_1px_rgba(255,255,255,0.6),inset_0_0_16px_rgba(148,224,255,0.22),0_0_16px_var(--glass-glow)]',
                'data-[open=true]:border-[color:var(--glass-border-glow)] disabled:cursor-default disabled:text-neutral-300',
              ]
            : bare
              ? [
                  'group flex min-w-0 cursor-pointer items-center gap-1.5 rounded-md text-left',
                  'outline-none focus-visible:ring-2 focus-visible:ring-sky-300 disabled:cursor-default',
                ]
              : [
                  'relative flex h-9 min-w-0 cursor-pointer items-center justify-between gap-2 overflow-hidden rounded-full px-4 text-left text-sm font-medium text-[ghostwhite]',
                  'border border-[color:var(--glass-border)] bg-[image:var(--glass-gradient)] shadow-[0_8px_20px_-8px_rgba(15,23,42,0.45),inset_0_1.5px_1px_rgba(255,255,255,0.55)]',
                  'outline-none hover:bg-[image:var(--glass-gradient-hover)] focus-visible:ring-2 focus-visible:ring-sky-300 disabled:cursor-not-allowed disabled:opacity-60',
                ],
          className,
        )}
        {...getReferenceProps()}
      >
        {sheen && (
          <>
            {/* static shine: both top corners alike (human 2026-11-05: none in the middle) */}
            <span aria-hidden data-testid="select-corner-shine" className={SHEEN_CORNER_SHINE} />
            {/* diagonal sheen: rests off the left edge, sweeps across on hover / focus; jumps back
                without a transition once disabled (no visible slide when a search starts) */}
            <span
              aria-hidden
              data-testid="select-sheen"
              className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 -skew-x-12 bg-[linear-gradient(90deg,rgba(255,255,255,0)_0%,rgba(255,255,255,0.22)_50%,rgba(255,255,255,0)_100%)] transition-transform duration-700 ease-out group-enabled:group-hover:translate-x-[300%] group-focus-visible:translate-x-[300%] group-disabled:transition-none motion-reduce:hidden"
            />
          </>
        )}
        {/* GlassInput's top glare */}
        {!bare && !sheen && (
          <span
            aria-hidden
            className="pointer-events-none absolute top-px right-1.5 left-1.5 h-1/2 rounded-[100px_100px_45%_45%] bg-[linear-gradient(180deg,rgba(255,255,255,0.45)_0%,rgba(255,255,255,0.15)_40%,rgba(255,255,255,0)_100%)]"
          />
        )}
        {currentIcon ? (
          <span className="relative flex min-w-0 items-center gap-1.5">
            <span className="flex shrink-0 items-center">{currentIcon}</span>
            <span className="min-w-0 truncate">{current}</span>
          </span>
        ) : (
          <span className="relative min-w-0 truncate">{current}</span>
        )}
        {sheen ? (
          <span
            aria-hidden
            className="relative grid size-6 shrink-0 place-items-center rounded-full border border-white/20 bg-white/10 shadow-[inset_0_1px_1px_rgba(255,255,255,0.4)] transition-colors group-enabled:group-hover:border-[color:var(--glass-border-glow)] group-disabled:opacity-0 motion-reduce:transition-none"
          >
            <FontAwesomeIcon
              icon={open ? faChevronUp : faChevronDown}
              data-testid={open ? 'chevron-up' : 'chevron-down'}
              className="text-[10px] text-sky-100"
            />
          </span>
        ) : (
          <FontAwesomeIcon
            icon={open ? faChevronUp : faChevronDown}
            data-testid={open ? 'chevron-up' : 'chevron-down'}
            className={cn(
              'relative shrink-0',
              bare
                ? 'text-[10px] text-sky-200/60 transition-colors group-hover:text-sky-100 group-disabled:opacity-0 motion-reduce:transition-none'
                : 'text-xs text-sky-200/90',
            )}
          />
        )}
      </button>
      {open && (
        <FloatingPortal>
          <FloatingFocusManager context={context} modal={false}>
            <div
              ref={refs.setFloating}
              style={floatingStyles}
              className="z-[60] flex outline-none"
              {...getFloatingProps()}
            >
              <GlassPanel
                glare={false}
                blur={popoverBlur}
                tone={popoverBlur ? 'blue' : 'dark'}
                className="min-h-0 w-full overflow-y-auto overscroll-contain rounded-xl p-1 text-[ghostwhite]"
              >
                {groups.map((group, g) => {
                  const headingId = `${baseId}-g${g}`;
                  return (
                    <div key={group.label} role="group" aria-labelledby={headingId}>
                      <div
                        id={headingId}
                        role="presentation"
                        className={cn(
                          'px-3 pt-2 pb-1 text-[11px] font-semibold tracking-wide text-sky-200/80 uppercase select-none',
                          g > 0 && 'mt-1 border-t border-[rgba(65,135,211,0.45)]',
                        )}
                      >
                        {group.label}
                      </div>
                      {group.options.map((option) => {
                        index++;
                        const i = index;
                        const selected = option.value === value;
                        return (
                          <div
                            key={option.value}
                            role="option"
                            aria-selected={selected}
                            aria-disabled={option.disabled || undefined}
                            data-active={activeIndex === i}
                            tabIndex={activeIndex === i ? 0 : -1}
                            ref={(el) => {
                              listRef.current[i] = el;
                              labelsRef.current[i] = option.label;
                            }}
                            className={cn(
                              'flex min-h-9 cursor-pointer items-center justify-between gap-4 rounded-md px-3 py-1.5 text-sm outline-none select-none max-sm:min-h-11',
                              'hover:bg-white/10 data-[active=true]:bg-white/12 aria-selected:font-semibold',
                              'aria-disabled:cursor-not-allowed aria-disabled:opacity-40 aria-disabled:hover:bg-transparent',
                            )}
                            {...getItemProps({
                              onClick: () => choose(i),
                              onKeyDown: (event) => {
                                if (event.key === 'Enter' || event.key === ' ') {
                                  event.preventDefault();
                                  choose(i);
                                }
                              },
                            })}
                          >
                            <span className="flex min-w-0 items-center gap-1.5">
                              {option.icon && (
                                <span className="flex shrink-0 items-center">{option.icon}</span>
                              )}
                              {option.description ? (
                                <span className="flex min-w-0 flex-col">
                                  <span className="truncate">{option.label}</span>
                                  <span className="truncate text-xs font-normal text-sky-100/60">
                                    {option.description}
                                  </span>
                                </span>
                              ) : (
                                <span className="min-w-0 truncate">{option.label}</span>
                              )}
                            </span>
                            {selected && (
                              <FontAwesomeIcon
                                icon={faCheck}
                                className="shrink-0 text-xs text-sky-200/90"
                              />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </GlassPanel>
            </div>
          </FloatingFocusManager>
        </FloatingPortal>
      )}
    </>
  );
}
