import { faShuffle, faCheck } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useId } from 'react';
import { cn } from '@/lib/utils';
import { showCardBackOnError } from '../../../data/sleeves';
import { cardSelectionStore } from '../../../state/cardSelectionStore';
import { useGameStore } from '../../../state/gameStore';
import { GameCard } from '../../atoms/GameCard';
import { GlassButton } from '../../atoms/GlassButton';
import { GlassDialog } from '../../atoms/GlassDialog';
import { useBoardDialogHost } from './boardDialogHost';
import { useCardFace } from './cardFace';
import { useGameRelay } from './useGameRelay';
import { HAND_SLOT } from './zones/Hand';

/**
 * Legacy Mulligan prompt as a required decision (human 2026-10-24): during boot stage MULLIGAN a
 * modal shows the dealt starting hand face up ("Keep this hand?"); "Keep" = no mulligan,
 * "Mulligan" = reshuffle and redeal (existing relay flow, one decision per player). It cannot be
 * dismissed (Escape / backdrop); it closes when the boot stage moves on. Rendered inside
 * `.game-board`, so the cards take the board's card size; they overlap like the hand when the
 * dialog is narrower than five cards. Clones (`register={false}`): the hand keeps the registry.
 */
export function MulliganDialog() {
  const open = useGameStore((s) => s.bootStage === 2);
  const hand = useGameStore((s) => s.hand);
  const face = useCardFace();
  const { decideMulligan } = useGameRelay();
  const titleId = useId();
  const host = useBoardDialogHost();
  return (
    <GlassDialog
      container={host}
      open={open}
      onClose={() => undefined}
      dismissible={false}
      labelledBy={titleId}
      size="lg"
      className="mx-auto w-fit max-w-full"
      header={
        <h2 id={titleId} className="pl-2 text-base font-semibold">
          Keep this hand?
        </h2>
      }
    >
      <div
        data-testid="mulligan-hand"
        className="mb-2 flex min-w-0 flex-nowrap justify-center-safe overflow-hidden p-2"
      >
        {hand.map((card, i) => {
          const f = face(card);
          return (
            // A click selects the card for the details view (sticky; on mobile the details dialog).
            <button
              key={card.uid}
              type="button"
              aria-label={f.name}
              onClick={() => cardSelectionStore.setSelected(card.cardId)}
              className={cn(
                i < hand.length - 1 ? HAND_SLOT : 'shrink-0',
                'cursor-pointer rounded-[5px] p-0 text-left',
              )}
            >
              <GameCard
                uid={card.uid}
                register={false}
                src={f.src}
                backSrc={f.back}
                faceUp
                alt={f.name}
                onError={showCardBackOnError}
              />
            </button>
          );
        })}
      </div>
      <div className="flex justify-end gap-2">
        <GlassButton
          blur={false}
          size="sm"
          icon={<FontAwesomeIcon icon={faShuffle} />}
          onClick={() => decideMulligan(true)}
        >
          Mulligan
        </GlassButton>
        <GlassButton
          blur={false}
          size="sm"
          icon={<FontAwesomeIcon icon={faCheck} />}
          onClick={() => decideMulligan(false)}
        >
          Keep
        </GlassButton>
      </div>
    </GlassDialog>
  );
}
