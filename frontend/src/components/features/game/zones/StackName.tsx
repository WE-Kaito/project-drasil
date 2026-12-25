import { NameBanner } from './NameBanner';

/**
 * Compact only (human 2026-12-25): the name of a battle-area / breeding stack's face-up top card
 * on the name banner along the card's bottom edge, where the ACE label sat before it moved to the
 * top-left corner. The lowest layer over the card: the "+X" stack count (`z-10`) and every badge
 * paint over it. Its bottom corners take the card's 5 px radius.
 */
export function StackName({ cardId }: { cardId: string }) {
  return (
    <NameBanner
      cardId={cardId}
      data-testid="stack-name"
      className="bottom-0 z-[5] w-full overflow-hidden rounded-b-[5px]"
    />
  );
}
