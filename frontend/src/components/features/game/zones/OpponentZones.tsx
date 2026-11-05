/**
 * Read-only zones of the other seat for the opponent half (revision 5; mirrored vertically only,
 * human 2026-10-25). They render seat
 * 1's PlayerState (empty in test mode: placeholders and counts), register their cards for future
 * indicators, and have no drags, drops, menus or clicks yet.
 */
import type { BoardStack, CardInstance, PlayerState } from '@drasil/shared';
import { useRef, type CSSProperties } from 'react';
import { faUser } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  CARD_BACK_URL,
  eggSleeveUrl,
  showCardBackOnError,
  sleeveUrl,
} from '../../../../data/sleeves';
import { useGameStore } from '../../../../state/gameStore';
import { Avatar } from '../../../atoms/Avatar';
import { GameCard } from '../../../atoms/GameCard';
import { GlassTile } from '../../../atoms/GlassTile';
import { cn } from '@/lib/utils';
import { useBoardUi } from '../boardUiStore';
import { useCardFace } from '../cardFace';
import { useGameSession } from '../useGameRelay';
import { UnderEdge } from './BoardCard';
import { COUNT_BADGE_COMPACT } from './Piles';
import { HAND_SLOT } from './Hand';
import { useSecuritySlide } from './securitySlide';

/** The other seat's sleeves (online: from the room's seat info; local: the defaults). */
function useOpponentSleeves(): { main: string; egg: string } {
  const main = useGameSession((s) => s.topMainSleeveId);
  const egg = useGameSession((s) => s.topEggSleeveId);
  return { main: sleeveUrl(main), egg: eggSleeveUrl(egg) };
}

/** One zone of the other seat; structural sharing keeps unchanged zones identical. */
function useOpponent<K extends keyof PlayerState>(key: K): PlayerState[K] {
  return useGameStore((s) => s.game.players[s.seat === 0 ? 1 : 0][key]);
}

const empty =
  'grid h-(--card-h) w-(--card-w) place-items-center rounded-[5px] border border-dashed border-white/15 text-[10px] text-white/30 compact:text-[8px] compact:[writing-mode:vertical-rl]';

/** Count badge; compact: smaller (half-size piles), `beside` the egg pile instead of over it. */
function Badge({
  testId,
  count,
  beside = false,
}: {
  testId: string;
  count: number;
  beside?: boolean;
}) {
  return (
    <span
      data-testid={testId}
      className={cn(
        'pointer-events-none absolute right-0.5 bottom-0.5 z-10 grid min-w-6 place-items-center rounded-full border border-rose-300/40 bg-black/75 px-1 font-awsum text-xs leading-5 text-[ghostwhite]',
        beside ? 'compact:static compact:leading-6' : COUNT_BADGE_COMPACT,
      )}
    >
      {count}
    </span>
  );
}

function Face({
  card,
  faceUp,
  field = false,
}: {
  card: CardInstance;
  faceUp?: boolean;
  /** A field (play-area) card: the short dark drop shadow (`field-card`, game.css). */
  field?: boolean;
}) {
  const f = useCardFace()(card);
  const sleeves = useOpponentSleeves();
  const shown = faceUp ?? card.faceUp;
  return (
    <GameCard
      uid={card.uid}
      src={f.src}
      backSrc={f.card?.cardType === 'Digi-Egg' ? sleeves.egg : sleeves.main}
      faceUp={shown}
      alt={shown ? f.name : 'Card back'}
      onError={showCardBackOnError}
      className={field ? 'field-card' : undefined}
    />
  );
}

/**
 * The other seat's avatar: its sprite (test mode: `TEST_OPPONENT_AVATAR`, "elizamon") or a
 * placeholder icon while no game runs; fills its cell (a size container), no name; not mirrored
 * (human 2026-10-25: it stands on the own avatar's side, so it faces the same way).
 */
export function OpponentAvatar() {
  const avatarId = useGameSession((s) => s.opponentAvatarId);
  return (
    <div
      data-testid="opp-badge"
      aria-label="Opponent"
      // Absolute like the own `PlayerBadge`: a `size-full` sprite inside an auto-sized grid track
      // resolved its 100 % against its own intrinsic size, so the sprite overflowed the small
      // compact cell (human 2026-10-25). The cell is positioned in every layout.
      className="absolute inset-0 grid place-items-center text-white/60 [container-type:size]"
    >
      {avatarId ? (
        <Avatar avatarId={avatarId} alt="" className="absolute inset-0 block size-full" />
      ) : (
        <FontAwesomeIcon icon={faUser} className="text-[min(70cqh,70cqw)]" />
      )}
    </div>
  );
}

/** Deck / egg deck / trash of the other seat: the pile (top card for trash) and its count. */
export function OpponentPile({ zone }: { zone: 'deck' | 'eggDeck' | 'trash' }) {
  const pile = useOpponent(zone);
  const top = zone === 'trash' ? pile.at(-1) : undefined;
  const egg = zone === 'eggDeck';
  const sleeves = useOpponentSleeves();
  return (
    // Compact landscape: the egg pile's count beside it (on its right, like the own).
    <div
      className={cn('relative', egg && 'compact:flex compact:items-center compact:gap-1.5')}
      data-testid={`opp-${zone}`}
      data-has-under={pile.length > 1 || undefined}
    >
      {pile.length === 0 ? (
        <span className={empty}>
          {zone === 'trash' ? 'Trash' : zone === 'deck' ? 'Deck' : 'Eggs'}
        </span>
      ) : top ? (
        <Face card={top} field />
      ) : (
        <img
          src={egg ? sleeves.egg : sleeves.main}
          data-testid={`opp-${zone}-sleeve`}
          alt=""
          className="field-card block h-(--card-h) w-(--card-w) rounded-[5px] object-cover"
          onError={(e) => (e.currentTarget.src = CARD_BACK_URL)}
        />
      )}
      {pile.length > 1 && <UnderEdge />}
      <Badge testId={`opp-${zone}-count`} count={pile.length} beside={egg} />
    </div>
  );
}

/**
 * The other seat's hand: a straight row of face-down cards (shown ones face up), in the own order,
 * overlapping like the own hand once it is full. Compact landscape (human 2026-10-25): a tiny
 * straight row (no arch / fan at any count), the cards as high as the strip above the opponent's
 * field (`opp-hand-small`, game.css, compact only); desktop / portrait keep the board card size.
 */
export function OpponentHand() {
  const hand = useOpponent('hand');
  return (
    <GlassTile
      tone="neutral"
      className="h-full min-w-0 compact:border-0 compact:bg-transparent compact:bg-none compact:shadow-none compact:filter-none"
    >
      <div
        data-testid="opp-hand"
        className="opp-hand-small flex h-full flex-row flex-nowrap items-start justify-center overflow-hidden rounded-lg p-1.5 compact:overflow-visible compact:p-0 compact:pt-0.5"
      >
        {/* Same order and overlap as the own hand (mirrored vertically only, human 2026-10-25):
            the last card (rightmost) stays fully visible; centred while they fit. */}
        {hand.map((c, i) => (
          <div key={c.uid} className={i < hand.length - 1 ? HAND_SLOT : 'shrink-0'}>
            <Face card={c} faceUp={c.faceUp} />
          </div>
        ))}
        {hand.length === 0 && (
          <span className="m-auto text-xs text-white/30 compact:hidden">Hand</span>
        )}
      </div>
    </GlassTile>
  );
}

/**
 * The other seat's security: the own column mirrored vertically (every layout, human
 * 2026-10-25) — turned sideways (−90°), the top card at the bottom (the centre-facing end), the
 * rest peek out above it (`security-turn-opp` in game.css; compact also `security-side`).
 */
export function OpponentSecurity() {
  const security = useOpponent('security');
  const column = useRef<HTMLDivElement>(null);
  // The cards above a removed top card slide down into place (`securitySlide.ts`).
  useSecuritySlide('opp', column, security);
  return (
    <div
      data-testid="opp-security"
      className="relative flex size-full min-h-0 flex-col items-center justify-end overflow-hidden rounded-lg p-1.5 compact:p-1"
    >
      {security.length === 0 ? (
        <span
          className={cn(empty, 'h-(--card-w) w-(--card-h) compact:[writing-mode:horizontal-tb]')}
        >
          Security
        </span>
      ) : (
        <div
          ref={column}
          data-security-zone="opp"
          className="flex max-h-full min-h-0 w-full flex-col"
        >
          {[...security].reverse().map((c, i, all) => (
            <div
              key={c.uid}
              data-security-uid={c.uid}
              className={
                i === all.length - 1
                  ? 'relative h-(--card-w) w-(--card-h) shrink-0'
                  : 'relative min-h-0 w-(--card-h) shrink basis-[calc(var(--card-w)*0.3)]'
              }
            >
              <div
                data-has-under={i > 0 || undefined}
                className="security-turn-opp absolute top-0 left-0"
              >
                <Face card={c} faceUp={c.faceUp} field />
                {i > 0 && <UnderEdge />}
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
      data-linked={stack.linked.length > 0}
      className="opp-stack relative isolate flex shrink-0 flex-col-reverse items-start data-[linked=true]:pr-(--link-peek)"
    >
      {/*
        Like the own fan (human 2026-10-25): the top card uppermost, the cards under it peek out
        below it. The stack stands on the centre-facing (bottom) edge of its area, like the own.
      */}
      {stack.cards.map((c, i) => (
        <div
          key={c.uid}
          data-has-under={i > 0 || undefined}
          className={
            i === stack.cards.length - 1 && stack.suspended
              ? 'stack-card stack-tilted relative rotate-[30deg] brightness-70'
              : 'stack-card relative'
          }
        >
          <Face card={c} field />
          {i > 0 && <UnderEdge />}
        </div>
      ))}
      {/* Linked cards like the own (mirrored vertically only: they peek out right as well). */}
      {stack.linked.length > 0 && (
        <div className="linked-col">
          {stack.linked.map((c) => (
            <div
              key={c.uid}
              data-testid="opp-linked-card"
              className="linked-slot relative h-(--card-w) w-(--card-h)"
            >
              <div className="absolute top-1/2 left-1/2 -translate-1/2 -rotate-90">
                <Face card={c} field />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * The other seat's battle area, left → right like the own (mirrored vertically only, human
 * 2026-10-25). The stacks stand on the centre-facing
 * (bottom) edge like the own ones, with the own fan (human 2026-10-25): the cell is a
 * `column-reverse` scroller, so tall fans grow away from the centre into scrollable space.
 */
export function OpponentBattle() {
  const battle = useOpponent('battleArea');
  return (
    <GlassTile tone="neutral" className="h-full min-w-0">
      <div
        data-testid="opp-battle"
        className="battle-scroll flex h-full min-h-0 flex-col-reverse overflow-auto overscroll-contain rounded-lg"
      >
        <div
          data-testid="opp-battle-row"
          className="tilt-pad flex w-max min-w-full shrink-0 grow flex-row flex-nowrap items-end justify-center gap-x-[calc(var(--card-w)*0.3)] self-start"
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
      <div
        data-testid="opp-breeding"
        className="fan-fit flex h-full flex-col items-center justify-end-safe p-1.5"
      >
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
  // The card still flying in (`boardUi.revealing`, opponent side) is laid out but invisible, so
  // the flight can land on it (like the own `RevealCards`).
  const revealing = useBoardUi((s) => (s.revealing?.side === 'opp' ? s.revealing.uid : null));
  return reveal.map((c, i) => (
    <div
      key={c.uid}
      className={cn(
        i < reveal.length - 1 ? HAND_SLOT : 'shrink-0',
        revealing === c.uid && 'invisible',
      )}
    >
      <div className="w-fit drop-shadow-[0_0_10px_rgba(0,0,0,0.75)]">
        <Face card={c} faceUp />
      </div>
    </div>
  ));
}
