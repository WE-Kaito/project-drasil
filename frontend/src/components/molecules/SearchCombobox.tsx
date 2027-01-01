import {
  FloatingPortal,
  autoUpdate,
  flip,
  offset,
  size,
  useDismiss,
  useFloating,
  useInteractions,
  useListNavigation,
} from '@floating-ui/react';
import { faXmark } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { cn } from '@/lib/utils';
import { GlassPanel } from '../atoms/GlassPanel';

export interface SearchComboboxProps {
  options: readonly string[];
  /** The chosen option, `''` = none. */
  value: string;
  onChange: (value: string) => void;
  /** Accessible name of the input. */
  label: string;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  /** Extra classes of the `<input>` itself (text size / alignment of the form it sits in). */
  inputClassName?: string;
}

/**
 * A text input that searches a long option list (case-insensitive substring) and picks one option:
 * a click, or Arrow keys + Enter, chooses; leaving the field takes an exact (case-insensitive)
 * match, an empty field clears the choice, anything else falls back to the current choice. The ×
 * button clears it. The list is a glass popover in a portal (Floating UI) that scrolls; it
 * holds every match (no row limit, human 2026-12-31: a cut list looked incomplete). The input has no blur of its own (it sits on a glass bar). Dumb: value in, `onChange` out.
 */
export function SearchCombobox({
  options,
  value,
  onChange,
  label,
  placeholder = '',
  disabled = false,
  className,
  inputClassName,
}: SearchComboboxProps) {
  const [text, setText] = useState(value);
  const [shownValue, setShownValue] = useState(value);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const listRef = useRef<(HTMLElement | null)[]>([]);
  const listId = useId();

  // An outside change of `value` (e.g. a reset) replaces the typed text.
  if (shownValue !== value) {
    setShownValue(value);
    setText(value);
  }

  const needle = text.trim().toLowerCase();
  const matches = needle ? options.filter((o) => o.toLowerCase().includes(needle)) : options;

  const { refs, floatingStyles, context } = useFloating({
    open,
    onOpenChange: setOpen,
    placement: 'bottom-start',
    strategy: 'fixed',
    whileElementsMounted: autoUpdate,
    middleware: [
      offset(4),
      flip({ padding: 8 }),
      size({
        padding: 8,
        apply({ rects, availableHeight, elements }) {
          elements.floating.style.minWidth = `${rects.reference.width}px`;
          elements.floating.style.maxHeight = `${Math.min(availableHeight, 280)}px`;
        },
      }),
    ],
  });

  const { getReferenceProps, getFloatingProps, getItemProps } = useInteractions([
    useDismiss(context),
    useListNavigation(context, {
      listRef,
      activeIndex,
      onNavigate: setActiveIndex,
      virtual: true,
      loop: true,
    }),
  ]);

  const choose = (option: string) => {
    setText(option);
    setOpen(false);
    setActiveIndex(null);
    if (option !== value) onChange(option);
  };

  const commit = () => {
    const exact = options.find((o) => o.toLowerCase() === needle);
    if (exact !== undefined) choose(exact);
    else if (!needle) choose('');
    else setText(value);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      const active = activeIndex !== null ? matches[activeIndex] : undefined;
      if (active !== undefined) choose(active);
      else commit();
    }
  };

  return (
    <div
      className={cn(
        'relative flex h-8 min-w-0 items-center rounded-full border border-[color:var(--glass-border)] bg-[image:var(--glass-gradient)] pr-1 pl-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] focus-within:ring-2 focus-within:ring-sky-300',
        disabled && 'opacity-60',
        className,
      )}
    >
      <input
        ref={refs.setReference}
        type="text"
        role="combobox"
        aria-label={label}
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        placeholder={placeholder}
        disabled={disabled}
        value={text}
        autoComplete="off"
        spellCheck={false}
        className={cn(
          'h-full min-w-0 flex-1 bg-transparent text-[13px] text-[ghostwhite] outline-none placeholder:text-neutral-400',
          inputClassName,
        )}
        {...getReferenceProps({
          onChange: (event) => {
            setText((event.target as HTMLInputElement).value);
            setOpen(true);
            setActiveIndex(null);
          },
          onFocus: () => setOpen(true),
          onClick: () => setOpen(true),
          // a click on an option never blurs (its mousedown keeps the focus, see below)
          onBlur: commit,
          onKeyDown,
        })}
      />
      {value && (
        <button
          type="button"
          aria-label={`Clear ${label}`}
          onClick={() => choose('')}
          className="grid size-6 shrink-0 cursor-pointer place-items-center rounded-full text-sky-100/80 outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-sky-300"
        >
          <FontAwesomeIcon icon={faXmark} className="text-xs" />
        </button>
      )}
      {open && matches.length > 0 && (
        <FloatingPortal>
          <div
            ref={refs.setFloating}
            style={floatingStyles}
            className="z-[60] flex outline-none"
            {...getFloatingProps()}
          >
            <GlassPanel
              glare={false}
              tone="blue"
              className="min-h-0 w-full overflow-y-auto overscroll-contain rounded-xl p-1 text-[ghostwhite]"
            >
              <div id={listId} role="listbox" aria-label={label}>
                {matches.map((option, i) => (
                  <div
                    key={option}
                    id={`${listId}-${i}`}
                    ref={(node) => {
                      listRef.current[i] = node;
                    }}
                    role="option"
                    aria-selected={option === value}
                    data-active={i === activeIndex}
                    className="cursor-pointer rounded-lg px-3 py-1.5 text-[13px] data-[active=true]:bg-white/15 aria-selected:text-[color:var(--headline-dodger)]"
                    {...getItemProps({
                      // keep the focus in the input (no blur commit before the click)
                      onMouseDown: (event) => event.preventDefault(),
                      onClick: () => choose(option),
                    })}
                  >
                    {option}
                  </div>
                ))}
              </div>
            </GlassPanel>
          </div>
        </FloatingPortal>
      )}
    </div>
  );
}
