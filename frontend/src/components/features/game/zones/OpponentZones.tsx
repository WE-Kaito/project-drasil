/**
 * Read-only zones of the other seat for the mirrored opponent half (revision 5). They render seat
 * 1's PlayerState (empty in test mode: placeholders and counts), register their cards for future
 * indicators, and have no drags, drops, menus or clicks yet.
 */
import type { BoardStack, CardInstance, PlayerState } from '@drasil/shared';
import type { CSSProperties } from 'react';
import { faUser } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  CARD_BACK_URL,
  eggSleeveUrl,
  showCardBackOnError,
  sleeveUrl,
} from '../../../../data/sleeves';
import { useGameStore } from '../../../../state/gameStore';
import { GameCard } from '../../../atoms/GameCard';
import { GlassTile } from '../../../atoms/GlassTile';
import { useCardFace } from '../cardFace';
import { HAND_SLOT } from './Hand';

const MAIN_SLEEVE = sleeveUrl('default');
const EGG_SLEEVE = eggSleeveUrl('default');

/** One zone of the other seat; structural sharing keeps unchanged zones identical. */
function useOpponent<K extends keyof PlayerState>(key: K): PlayerState[K] {
  return useGameStore((s) => s.game.players[s.seat === 0 ? 1 : 0][key]);
}

const empty =
  'grid h-(--card-h) w-(--card-w) place-items-center rounded-[5px] border border-dashed border-white/15 text-[10px] text-white/30';

function Badge({ testId, count }: { testId: string; count: number }) {
  return (
    <span
      data-testid={testId}
      className="pointer-events-none absolute right-0.5 bottom-0.5 z-10 grid min-w-6 place-items-center rounded-full border border-rose-300/40 bg-black/75 px-1 font-awsum text-xs leading-5 text-[ghostwhite]"
    >
      {count}
    </span>
  );
}

function Face({ card, faceUp }: { card: CardInstance; faceUp?: boolean }) {
  const f = useCardFace()(card);
  const shown = faceUp ?? card.faceUp;
  return (
    <GameCard
      uid={card.uid}
      src={f.src}
      backSrc={f.card?.cardType === 'Digi-Egg' ? EGG_SLEEVE : MAIN_SLEEVE}
      faceUp={shown}
      alt={shown ? f.name : 'Card back'}
      onError={showCardBackOnError}
    />
  );
}

/**
 * The other seat's avatar (a placeholder icon until seat 1 has a player): fills its cell (a size
 * container), no name; mirrored so it faces the board centre (the own sprite is not).
 */
export function OpponentAvatar() {
  return (
    <div
      data-testid="opp-badge"
      aria-label="Opponent"
      className="grid size-full place-items-center text-white/60 [container-type:size]"
    >
      <FontAwesomeIcon icon={faUser} className="-scale-x-100 text-[min(70cqh,70cqw)]" />
    </div>
  );
}

/** Deck / egg deck / trash of the other seat: the pile (top card for trash) and its count. */
export function OpponentPile({ zone }: { zone: 'deck' | 'eggDeck' | 'trash' }) {
  const pile = useOpponent(zone);
  const top = zone === 'trash' ? pile.at(-1) : undefined;
  return (
    <div className="relative" data-testid={`opp-${zone}`}>
      {pile.length === 0 ? (
        <span className={empty}>
          {zone === 'trash' ? 'Trash' : zone === 'deck' ? 'Deck' : 'Eggs'}
        </span>
      ) : top ? (
        <Face card={top} />
      ) : (
        <img
          src={zone === 'eggDeck' ? EGG_SLEEVE : MAIN_SLEEVE}
          alt=""
          className="block h-(--card-h) w-(--card-w) rounded-[5px] object-cover"
          onError={(e) => (e.currentTarget.src = CARD_BACK_URL)}
        />
      )}
      <Badge testId={`opp-${zone}-count`} count={pile.length} />
    </div>
  );
}

/** The other seat's hand: face-down cards (shown ones face up), mirrored order. */
export function OpponentHand() {
  const hand = useOpponent('hand');
  return (
    <GlassTile tone="neutral" className="h-full min-w-0">
      <div
        data-testid="opp-hand"
        className="flex h-full flex-row-reverse flex-nowrap items-start overflow-hidden rounded-lg p-1.5"
      >
        {/* Same overlap as the own hand, mirrored: the last card (leftmost) stays fully visible. */}
        {hand.map((c, i) => (
          <div key={c.uid} className={i < hand.length - 1 ? HAND_SLOT : 'shrink-0'}>
            <Face card={c} faceUp={c.faceUp} />
          </div>
        ))}
        {hand.length === 0 && <span className="m-auto text-xs text-white/30">Hand</span>}
      </div>
    </GlassTile>
  );
}

/** The other seat's security: an upright face-down row, mirrored (top card on the right). */
export function OpponentSecurity() {
  const security = useOpponent('security');
  return (
    <div
      data-testid="opp-security"
      className="relative flex size-full min-w-0 items-center justify-end overflow-hidden rounded-lg p-1.5"
    >
      {security.length === 0 ? (
        <span className={empty}>Security</span>
      ) : (
        <div className="flex h-full min-w-0 flex-row items-center justify-end">
          {[...security].reverse().map((c, i, all) => (
            <div
              key={c.uid}
              className={
                i === all.length - 1
                  ? 'relative h-(--card-h) w-(--card-w) shrink-0'
                  : 'relative h-(--card-h) min-w-0 shrink basis-[calc(var(--card-w)*0.45)]'
              }
            >
              <div className="absolute top-0 left-0">
                <Face card={c} faceUp={c.faceUp} />
              </div>
            </div>
          ))}
        </div>
      )}
      <Badge testId="opp-security-count" count={security.length} />
    </div>
  );
}

function ReadonlyStack({ stack }: { stack: BoardStack }) {
  return (
    <div
      data-testid="opp-stack"
      // `--n`: card count, for the breeding fit (`game.css`).
      style={{ '--n': Math.max(stack.cards.length, 1) } as CSSProperties}
      className="opp-stack relative flex shrink-0 flex-col items-start"
    >
      {/* Mirrored fan: the bottom card at the far edge, the top card nearest the centre. */}
      {stack.cards.map((c, i) => (
        <div
          key={c.uid}
          className={
            i === stack.cards.length - 1 && stack.suspended
              ? 'stack-card rotate-[30deg] brightness-70'
              : 'stack-card'
          }
        >
          <Face card={c} />
        </div>
      ))}
    </div>
  );
}

/** The other seat's battle area, mirrored: stacks hang from the top edge, right → left. */
export function OpponentBattle() {
  const battle = useOpponent('battleArea');
  return (
    <GlassTile tone="neutral" className="h-full min-w-0">
      <div data-testid="opp-battle" className="battle-scroll h-full overflow-auto rounded-lg">
        {/* Mirrored: the row hangs from the top edge, so tall fans grow downward (scroll as usual). */}
        <div
          data-testid="opp-battle-row"
          className="tilt-pad flex min-h-full w-max min-w-full flex-row-reverse flex-nowrap items-start justify-center gap-x-[calc(var(--card-w)*0.3)]"
        >
          {battle.map((s) => (
            <ReadonlyStack key={s.id} stack={s} />
          ))}
          {battle.length === 0 && (
            <span className="m-auto text-xs text-white/25">Opponent battle area</span>
          )}
        </div>
      </div>
    </GlassTile>
  );
}

export function OpponentBreeding() {
  const breeding = useOpponent('breedingArea');
  return (
    <GlassTile tone="neutral" className="h-full overflow-visible">
      <div data-testid="opp-breeding" className="fan-fit flex h-full flex-col items-center p-1.5">
        {breeding ? (
          <ReadonlyStack stack={breeding} />
        ) : (
          <span className="my-auto text-xs text-white/30">Breeding</span>
        )}
      </div>
    </GlassTile>
  );
}

/** The other seat's revealed cards for the reveal overlay: read-only, side by side, face up. */
export function OpponentReveal() {
  const reveal = useOpponent('reveal');
  return reveal.map((c, i) => (
    <div key={c.uid} className={i < reveal.length - 1 ? HAND_SLOT : 'shrink-0'}>
      <div className="w-fit drop-shadow-[0_0_10px_rgba(0,0,0,0.75)]">
        <Face card={c} faceUp />
      </div>
    </div>
  ));
}
