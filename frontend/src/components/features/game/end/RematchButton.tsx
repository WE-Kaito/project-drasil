import { faRepeat } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { cn } from '@/lib/utils';
import { GlassButton } from '../../../atoms/GlassButton';

/**
 * Coloured end-screen / finishing-blow buttons (human 2026-11-07, follow-up): the button surface
 * and edge carry the colour, the label and icon keep the normal text colour. Also the deck-pick
 * stage's Ready (green) / Reroll (yellow); disabled they keep the colour at the button's 50 %.
 */
export const FILLED = {
  red: 'border-red-400/70 text-white bg-[image:linear-gradient(135deg,rgb(239_68_68/0.55),rgb(153_27_27/0.5))]! hover:bg-[image:linear-gradient(135deg,rgb(239_68_68/0.7),rgb(153_27_27/0.62))]!',
  green:
    'border-emerald-300/70 text-white bg-[image:linear-gradient(135deg,rgb(52_211_153/0.5),rgb(6_95_70/0.5))]! hover:bg-[image:linear-gradient(135deg,rgb(52_211_153/0.66),rgb(6_95_70/0.62))]!',
  // Deck-pick "Reroll" (human 2026-11-07, ADR-066).
  yellow:
    'border-amber-300/70 text-white bg-[image:linear-gradient(135deg,rgb(252_211_77/0.5),rgb(146_100_10/0.5))]! hover:bg-[image:linear-gradient(135deg,rgb(252_211_77/0.66),rgb(146_100_10/0.62))]!',
  aquamarine:
    'border-[rgb(127_255_212/0.7)] text-white bg-[image:linear-gradient(135deg,rgb(127_255_212/0.45),rgb(32_140_120/0.5))]! hover:bg-[image:linear-gradient(135deg,rgb(127_255_212/0.6),rgb(32_140_120/0.62))]!',
} as const;

/**
 * "Rematch?" (human 2026-11-07, ADR-063): aquamarine, `faRepeat`, with the vote counter "(x/2)"
 * when `votes` is given (online). `pressed`: the own vote is in (a second click takes it back).
 * Page bars: glass with the aquamarine label / icon; `filled` (end screen): the button itself is
 * aquamarine, the icon keeps the text colour.
 */
export function RematchButton({
  votes,
  pressed = false,
  disabled = false,
  compactLabel = false,
  filled = false,
  label,
  onClick,
  className,
}: {
  votes?: number;
  pressed?: boolean;
  disabled?: boolean;
  /** Page bars: the label hides below `sm`, the icon stays. */
  compactLabel?: boolean;
  /** End screen: the colour on the button, not on the icon / label. */
  filled?: boolean;
  /** `/playground`: "Restart" instead of "Rematch?" (human 2026-11-15). */
  label?: string;
  onClick: () => void;
  className?: string;
}) {
  return (
    <GlassButton
      blur={false}
      size="sm"
      data-testid="rematch-button"
      aria-label={label ?? (votes === undefined ? 'Rematch' : `Rematch (${votes}/2)`)}
      aria-pressed={votes === undefined ? undefined : pressed}
      disabled={disabled}
      icon={<FontAwesomeIcon icon={faRepeat} className={filled ? undefined : 'text-(--rematch)'} />}
      onClick={onClick}
      className={cn(
        filled ? FILLED.aquamarine : 'text-(--rematch)',
        pressed && 'shadow-[inset_0_0_10px_rgb(127_255_212/0.55)]',
        className,
      )}
    >
      <span className={cn('whitespace-nowrap', compactLabel && 'max-sm:hidden')}>
        {label ?? 'Rematch?'}
        {votes !== undefined && <span className="ml-1 tabular-nums">({votes}/2)</span>}
      </span>
    </GlassButton>
  );
}
