import type { ReactNode, Ref } from 'react';
import { cn } from '@/lib/utils';
import { DECK_PANEL_FRAME, DeckPanel, type DeckPanelProps } from './DeckPanel';

export interface DeckChoiceCardProps {
  /** Stable key of the deck on the box (`data-deck-id`). */
  deckId: string;
  /** The deck; `null` shows the empty frame (its data is still loading). */
  deck: Omit<DeckPanelProps, 'title' | 'framed' | 'action' | 'corner' | 'owner'> | null;
  /** Lower-case primary card colour (`deckGlowColor`), for the glow. */
  color: string | null;
  /** Accessible name of the button. */
  label: string;
  /** Lit with the glow of the deck's colour. */
  chosen: boolean;
  /** `aria-pressed` of the button; leave out where nothing can be chosen (spectators). */
  pressed?: boolean;
  /** ~15 % darker. */
  dim?: boolean;
  disabled?: boolean;
  onChoose: () => void;
  /** A tag in the card's top right corner (`DECK_TAG`). */
  corner?: ReactNode;
  buttonRef?: Ref<HTMLButtonElement>;
  cardTestId: string;
  buttonTestId: string;
}

/** Small tag on or above a deck card; the look of the chat's sender labels (`ChatList`). */
export const DECK_TAG =
  'rounded-full bg-black/45 nature:bg-black/80 px-2 py-0.5 text-[10px] leading-none font-bold uppercase';

/**
 * A deck stat card (`DeckPanel`) that is one big button: the deck-pick stage's two cards and the
 * playground's deck dialog. Glow, hover and press styles are in `deckPick.css`; they react only
 * while the card is enabled.
 */
export function DeckChoiceCard({
  deckId,
  deck,
  color,
  label,
  chosen,
  pressed,
  dim = false,
  disabled = false,
  onChoose,
  corner,
  buttonRef,
  cardTestId,
  buttonTestId,
}: DeckChoiceCardProps) {
  return (
    <div
      data-testid={cardTestId}
      data-deck-id={deckId}
      data-chosen={chosen}
      data-dim={dim}
      data-deck-color={color ?? undefined}
      data-interactive={!disabled}
      className={cn(
        'deck-choice relative w-[286px] max-w-full rounded-[12px] brightness-100',
        'data-[dim=true]:brightness-[0.85]',
        'data-[chosen=true]:shadow-[0_0_18px_3px_var(--deck-glow,var(--glass-glow))]',
      )}
    >
      {deck ? (
        <DeckPanel {...deck} corner={corner} />
      ) : (
        <div className={cn('box-content h-[180px] w-[280px] p-[3px]', DECK_PANEL_FRAME)} />
      )}
      {/* The whole card is the button (over the panel: a button may not hold an article). */}
      <button
        ref={buttonRef}
        type="button"
        data-testid={buttonTestId}
        aria-label={label}
        aria-pressed={pressed}
        disabled={disabled}
        onClick={onChoose}
        className="absolute inset-0 z-[5] cursor-pointer rounded-[12px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300 disabled:cursor-default"
      />
    </div>
  );
}
