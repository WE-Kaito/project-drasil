import { NameBanner } from './NameBanner';

/**
 * Compact only (human 2026-12-25): the name of an own hand card on a small banner in the card's
 * colours, just above a quarter of the card's height. The extended hand's lower part lies below the
 * screen edge, and with it the printed name. As wide as the card, not its slot (which carries the
 * spacing and shrinks when the hand overlaps); no z-index, so the right neighbour covers it like
 * the card itself. A dual card's two bands stand on that line, the Option's name lowest. Hidden
 * for cards without a known colour (unknown ids).
 */
export function HandName({ cardId }: { cardId: string }) {
  return (
    <NameBanner
      cardId={cardId}
      data-testid="hand-name"
      className="hand-name bottom-[26%] w-(--card-w) shadow-[0_0_2px_rgba(0,0,0,0.8)]"
    />
  );
}
