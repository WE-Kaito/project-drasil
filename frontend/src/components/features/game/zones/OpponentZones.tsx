/**
 * Read-only zones of the other seat for the opponent half (revision 5; mirrored vertically only,
 * human 2026-10-25). They render seat
 * 1's PlayerState (empty in test mode: placeholders and counts) and register their cards for the
 * indicators. No drags or drops; every card is inspectable and has a "Target Card" menu, the
 * trash opens read-only (human 2026-11-05, divergence #92).
 *
 * Spectators (ADR-081) see both halves this way: `HalfSideContext` `bottom` renders the bottom
 * seat with the same read-only zones in the own half's orientation (security turned like the own,
 * hand row on the bottom edge, name below the avatar) and `spec-…` test ids. Their cards arrive
 * redacted (`HIDDEN` / `HIDDEN-EGG` placeholders), so a face-down card has no face to show.
 */
import {
  HIDDEN_EGG_ID,
  resolveGameCard,
  type BoardStack,
  type CardInstance,
  type PlayerState,
} from '@drasil/shared';
import { useRef, type CSSProperties, type KeyboardEvent } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { faEgg, faTrashCan, faUser } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  CARD_BACK_URL,
  eggSleeveUrl,
  showCardBackOnError,
  sleeveUrl,
} from '../../../../data/sleeves';
import { useGameStore } from '../../../../state/gameStore';
import { isTamerStack } from '../../../../state/topCardInfo';
import { Avatar } from '../../../atoms/Avatar';
import { RoundAvatar } from '../../../atoms/RoundAvatar';
import { GameCard } from '../../../atoms/GameCard';
import { GlassTile } from '../../../atoms/GlassTile';
import { cn } from '@/lib/utils';
import { boardUi, useBoardUi } from '../boardUiStore';
import { useCardFace } from '../cardFace';
import { useGameSession } from '../useGameRelay';
import { UnderEdge } from './BoardCard';
import { COUNT_BADGE_COMPACT } from './Piles';
import { HAND_SLOT, HAND_STACK_SLOT } from './Hand';
import { useSecuritySlide } from './securitySlide';
import { AceLabel } from './AceLabel';
import { TopBadges } from './TopBadges';
import { AVATAR_AREA, AVATAR_ROUND, AVATAR_SPRITE, BADGE, NAME_OPP, NAME_OWN } from './boardAvatar';
import { halfPrefix, useHalfSide } from './halfSide';
import { StackCount, StackCountTab } from './StackCount';
import { StackName } from './StackName';
import { useBottomDiscordAvatar, useTopDiscordAvatar } from './useDiscordAvatars';
import { OpponentAvatarMenu } from './OpponentAvatarMenu';
import { useMe } from '../../../../data/useMe';

/**
 * The half's sleeves (online: from the room's seat info; local: the defaults). Top: the other
 * seat's; bottom (spectators): the bottom seat's.
 */
export function useOpponentSleeves(): { main: string; egg: string } {
  const bottom = useHalfSide() === 'bottom';
  const main = useGameSession((s) => (bottom ? s.mainSleeveId : s.topMainSleeveId));
  const egg = useGameSession((s) => (bottom ? s.eggSleeveId : s.topEggSleeveId));
  return { main: sleeveUrl(main), egg: eggSleeveUrl(egg) };
}

/** One zone of the half's seat; structural sharing keeps unchanged zones identical. */
function useOpponent<K extends keyof PlayerState>(key: K): PlayerState[K] {
  const bottom = useHalfSide() === 'bottom';
  return useGameStore((s) => s.game.players[bottom ? s.seat : s.seat === 0 ? 1 : 0][key]);
}

const empty =
  'grid h-(--card-h) w-(--card-w) place-items-center rounded-[5px] border border-dashed loose-label border-white/15 nature:border-white/35 text-[10px] text-white/30 nature:text-white/80 compact:text-[8px] compact:[writing-mode:vertical-rl]';

/**
 * Count badge; compact: smaller (small piles), `above` the egg deck / deck as a plain centred
 * number instead (human 2026-11-05, like the own).
 */
function Badge({ testId, count }: { testId: string; count: number }) {
  return (
    <span
      data-testid={testId}
      className={cn(
        'pointer-events-none absolute right-0.5 bottom-0.5 z-10 grid min-w-6 place-items-center rounded-full border border-rose-300/40 bg-(--badge-face) px-1 font-awsum text-xs leading-5 text-[ghostwhite]',
        COUNT_BADGE_COMPACT,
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
  menu = true,
}: {
  card: CardInstance;
  faceUp?: boolean;
  /** A field (play-area) card: the short dark drop shadow (`field-card`, game.css). */
  field?: boolean;
  /** `false`: the pile's own menu / click wins (the trash's top card). */
  menu?: boolean;
}) {
  const f = useCardFace()(card);
  const sleeves = useOpponentSleeves();
  const shown = faceUp ?? card.faceUp;
  // Human 2026-11-05: the board's delegated handlers read these — a click selects a visible card
  // for the details view, right-click / long press opens "Target Card" (`opp` menu). A face-down
  // card carries no card id (its face never reaches the DOM).
  return (
    <GameCard
      uid={card.uid}
      src={f.src}
      backSrc={
        card.cardId === HIDDEN_EGG_ID || f.card?.cardType === 'Digi-Egg'
          ? sleeves.egg
          : sleeves.main
      }
      faceUp={shown}
      alt={shown ? f.name : 'Card back'}
      onError={showCardBackOnError}
      className={field ? 'field-card' : undefined}
      data-menu={menu ? 'opp' : undefined}
      data-uid={menu ? card.uid : undefined}
      data-visible={menu ? shown : undefined}
      data-card-id={menu && shown ? card.cardId : undefined}
    />
  );
}

/**
 * The other seat's avatar: its sprite (test mode: `TEST_OPPONENT_AVATAR`, "elizamon") or a
 * placeholder icon while no game runs, at most 128 px and centred in its cell, with the player's
 * name above it at the cell's top end, in the flow (compact, #138: the top seat's name runs
 * sideways right of their avatar and egg deck, the bottom seat's is not shown; `boardAvatar.ts`,
 * human 2026-11-07, divergence #102). Online the name comes from the room's seat
 * info; the /playground solo opponent is "Opponent". Like the own avatar the sprite is flipped
 * horizontally outside compact (human 2026-11-05). A seat with the Discord avatar option (ADR-065)
 * shows that image instead, round with a glass ring and not flipped.
 */
export function OpponentAvatar() {
  const bottom = useHalfSide() === 'bottom';
  const prefix = bottom ? 'spec' : 'opp';
  const avatarId = useGameSession((s) => (bottom ? s.bottomAvatarId : s.opponentAvatarId));
  const topDiscord = useTopDiscordAvatar();
  const bottomDiscord = useBottomDiscordAvatar();
  const discordUrl = bottom ? bottomDiscord : topDiscord;
  const name = useGameSession((s) =>
    s.status === 'playing' ? ((bottom ? s.bottomName : s.topName) ?? 'Opponent') : null,
  );
  // Online with a real opponent only (not /playground, never the own seat): the friend / block menu.
  const { data: me } = useMe();
  const meId = me && !me.banned ? me.id : null;
  const menuUserId = useGameSession((s) => {
    const id = bottom ? s.bottomUserId : s.topUserId;
    return s.mode === 'online' && s.status === 'playing' && id !== meId ? id : null;
  });
  const nameEl = name && (
    <span data-testid={`${prefix}-name`} title={name} className={bottom ? NAME_OWN : NAME_OPP}>
      {name}
    </span>
  );
  return (
    <div
      data-testid={`${prefix}-badge`}
      aria-label={bottom ? (name ?? 'Player') : 'Opponent'}
      className={cn(BADGE, 'text-white/60')}
    >
      {!bottom && nameEl}
      <div className={AVATAR_AREA}>
        {discordUrl ? (
          <RoundAvatar src={discordUrl} alt={name ?? 'Opponent'} className={AVATAR_ROUND} />
        ) : avatarId ? (
          <Avatar avatarId={avatarId} alt="" className={AVATAR_SPRITE} />
        ) : (
          <FontAwesomeIcon
            icon={faUser}
            className="absolute inset-0 m-auto text-[min(70cqh,70cqw)]"
          />
        )}
        {menuUserId && name && <OpponentAvatarMenu userId={menuUserId} name={name} />}
      </div>
      {bottom && nameEl}
    </div>
  );
}

/**
 * Deck / egg deck / trash of the other seat: the pile (top card for trash) and its count badge
 * (compact too since deck and egg deck are full-size piles again, human 2026-11-15, #139; before,
 * #86: their count a plain number above the small pile).
 */
export function OpponentPile({ zone }: { zone: 'deck' | 'eggDeck' | 'trash' }) {
  const side = useHalfSide();
  const prefix = halfPrefix(side);
  // The bottom half's trash (spectators) opens its own read-only dialog.
  const openTrash = () =>
    boardUi.set(side === 'bottom' ? { specTrashOpen: true } : { oppTrashOpen: true });
  const pile = useOpponent(zone);
  const trash = zone === 'trash';
  const top = trash ? pile.at(-1) : undefined;
  const targeted = useGameStore((s) =>
    trash
      ? s.highlights.some((h) => h.kind === 'target' && pile.some((c) => c.uid === h.cardId))
      : false,
  );
  const egg = zone === 'eggDeck';
  const sleeves = useOpponentSleeves();
  return (
    <div className="relative">
      <div
        className={cn('relative', trash && 'opp-trash-pile')}
        data-testid={`${prefix}-${zone}`}
        data-has-under={pile.length > 1 || undefined}
        // The trash (human 2026-11-05): a click opens it read-only, right-click / long press
        // offers "Open Trash"; a "Target Card" on one of its cards glows on the pile.
        {...(trash && {
          'data-menu': 'oppTrash',
          'data-highlight': targeted ? 'target' : undefined,
          role: 'button',
          tabIndex: 0,
          'aria-label': side === 'bottom' ? 'Trash' : 'Opponent trash',
          title: side === 'bottom' ? 'Open trash' : 'Open opponent trash',
          onClick: openTrash,
          onKeyDown: (e: KeyboardEvent) => {
            if (e.key === 'Enter' || e.key === ' ') openTrash();
          },
        })}
      >
        {pile.length === 0 ? (
          <span className={empty} data-testid={`${prefix}-${zone}-empty`}>
            {zone === 'trash' ? (
              <FontAwesomeIcon icon={faTrashCan} className="text-sm compact:text-[10px]" />
            ) : egg ? (
              <FontAwesomeIcon icon={faEgg} className="text-sm compact:text-[10px]" />
            ) : (
              'Deck'
            )}
          </span>
        ) : top ? (
          <Face card={top} field menu={false} />
        ) : (
          <img
            src={egg ? sleeves.egg : sleeves.main}
            data-testid={`${prefix}-${zone}-sleeve`}
            alt=""
            className="field-card block h-(--card-h) w-(--card-w) rounded-[5px] object-cover"
            onError={(e) => (e.currentTarget.src = CARD_BACK_URL)}
          />
        )}
        {pile.length > 1 && <UnderEdge />}
      </div>
      <Badge testId={`${prefix}-${zone}-count`} count={pile.length} />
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
  const side = useHalfSide();
  const hand = useOpponent('hand');
  return (
    <GlassTile
      tone="neutral"
      className="hand-pane h-full min-w-0 compact:border-0 compact:bg-transparent compact:bg-none compact:shadow-none compact:filter-none"
    >
      <div
        data-testid={`${halfPrefix(side)}-hand`}
        data-side={side}
        // Bottom (spectators): the row stands on the board's bottom edge like the own hand.
        className="opp-hand-small hand-row flex h-full flex-row flex-nowrap items-start justify-center overflow-hidden rounded-lg p-1.5 compact:overflow-visible compact:p-0 compact:pt-0.5 data-[side=bottom]:items-end compact:data-[side=bottom]:pt-0 compact:data-[side=bottom]:pb-0.5"
      >
        {/* Same order and overlap as the own hand (mirrored vertically only, human 2026-10-25):
            the newest card on their deck's side (right; compact too since #135), on top and fully
            visible (human 2026-11-05); centred while they fit. */}
        {hand.map((c, i) => (
          <div
            key={c.uid}
            data-has-under={i > 0 || undefined}
            className={cn('relative', i < hand.length - 1 ? HAND_STACK_SLOT : 'shrink-0')}
          >
            <Face card={c} faceUp={c.faceUp} />
            {/* lies over its predecessor: the edge on that side (`hand-row`, game.css) */}
            {i > 0 && <UnderEdge />}
          </div>
        ))}
        {hand.length === 0 && (
          <span className="loose-label m-auto text-xs text-white/30 nature:text-white/80 compact:hidden">
            Hand
          </span>
        )}
      </div>
    </GlassTile>
  );
}

/**
 * The other seat's security: the own column mirrored vertically (every layout, human
 * 2026-10-25) — turned sideways (−90°), the top card at the bottom (the centre-facing end), the
 * rest peek out above it (`security-turn-opp` in game.css; compact also `security-side`). Empty, it
 * holds the hidden "GAME" finishing-blow marker (ADR-063). Bottom half (spectators, ADR-081): the
 * own column's orientation — turned 90°, the top card on top (the centre-facing end), the rest
 * peeking out below it.
 */
export function OpponentSecurity() {
  const side = useHalfSide();
  const bottom = side === 'bottom';
  const security = useOpponent('security');
  // The "GAME" marker only while the game has no result (human 2026-11-07).
  const running = useGameStore((st) => st.result === null);
  const column = useRef<HTMLDivElement>(null);
  // The cards above a removed top card slide down into place (`securitySlide.ts`); the bottom
  // half slides like the own column.
  useSecuritySlide(bottom ? 'own' : 'opp', column, security);
  return (
    <div
      data-testid={`${halfPrefix(side)}-security`}
      className={cn(
        'relative flex size-full min-h-0 flex-col items-center overflow-hidden rounded-lg p-1.5 compact:p-1',
        bottom ? 'justify-start' : 'justify-end',
      )}
    >
      {security.length === 0 ? (
        <>
          <span
            className={cn(empty, 'h-(--card-w) w-(--card-h) compact:[writing-mode:horizontal-tb]')}
          >
            Security
          </span>
          {/* Finishing blow (human 2026-11-07, ADR-063): shown by CSS (game.css) only while
              this empty zone is an attack target, and only before the game has a result. */}
          {running && (
            <span className="pointer-events-none absolute inset-0 grid place-items-center">
              <span
                data-finishing-marker
                data-testid="finishing-marker"
                className="font-pixel text-4xl leading-none text-night-blue compact:text-2xl"
              >
                GAME
              </span>
            </span>
          )}
        </>
      ) : (
        <div
          ref={column}
          data-security-zone={bottom ? 'own' : 'opp'}
          className={cn(
            'flex max-h-full min-h-0 w-full',
            bottom ? 'flex-col-reverse items-center' : 'flex-col',
          )}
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
                className={
                  bottom
                    ? 'security-turn absolute top-0 right-0'
                    : 'security-turn-opp absolute top-0 left-0'
                }
              >
                <Face card={c} faceUp={c.faceUp} field />
                {i > 0 && <UnderEdge />}
              </div>
            </div>
          ))}
        </div>
      )}
      <Badge testId={`${halfPrefix(side)}-security-count`} count={security.length} />
    </div>
  );
}

/** One stack of the half's seat by id (battle area or breeding); unchanged stacks keep their object. */
function useOpponentStack(stackId: string, zone: 'battleArea' | 'breedingArea'): BoardStack | null {
  const bottom = useHalfSide() === 'bottom';
  return useGameStore((s) => {
    const p = s.game.players[bottom ? s.seat : s.seat === 0 ? 1 : 0];
    return zone === 'breedingArea'
      ? p.breedingArea?.id === stackId
        ? p.breedingArea
        : null
      : (p.battleArea.find((x) => x.id === stackId) ?? null);
  });
}

/**
 * A stack of the other seat: the own fan, suspension tilt and linked cards, and the own top-card
 * badges (`TopBadges`: DP with modifiers and link DP, security-attack modifier, keywords, level,
 * ACE, "treated as" colours, SICK / TAUNT / IMMUNE; human 2026-11-06), precomputed per stack in the
 * store's write path (`oppStackInfo`, null for a face-down top). Subscribes to its own stack only.
 */
function ReadonlyStack({
  stackId,
  zone,
}: {
  stackId: string;
  zone: 'battleArea' | 'breedingArea';
}) {
  const side = useHalfSide();
  const stack = useOpponentStack(stackId, zone);
  // The bottom half's badges are the store's `stackInfo` (its seat is the store's seat).
  const info = useGameStore(
    (s) => (side === 'bottom' ? s.stackInfo : s.oppStackInfo)[stackId] ?? null,
  );
  // "Target Card" on any of its cards (human 2026-11-05): the own stack's red glow (`game.css`).
  const targeted = useGameStore((s) =>
    stack
      ? s.highlights.some(
          (h) =>
            h.kind === 'target' &&
            (stack.cards.some((c) => c.uid === h.cardId) ||
              stack.linked.some((c) => c.uid === h.cardId)),
        )
      : false,
  );
  // Experimental (human 2026-12-25, #156): the battle row stands tamer stacks at its right end.
  const tamer = useGameStore((s) => {
    const ctx = s.ctx;
    return !!ctx && isTamerStack(stack, (id) => resolveGameCard(ctx, id));
  });
  if (!stack) return null;
  return (
    <div
      data-testid={`${halfPrefix(side)}-stack`}
      data-stack-id={stack.id}
      data-count={stack.cards.length}
      data-suspended={stack.suspended}
      data-highlight={targeted ? 'target' : undefined}
      data-tamer={tamer || undefined}
      // `--n`: card count, for the fan fit (`game.css`).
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
          {/* the count first and a layer lower: everything on the card paints over it */}
          {i === stack.cards.length - 1 && c.faceUp && <StackName cardId={c.cardId} />}
          {i === stack.cards.length - 1 && <StackCount under={i} />}
          {/* compact: the count hangs under the top card, on the card below it */}
          {i === stack.cards.length - 2 && (
            <StackCountTab
              under={i + 1}
              cardId={stack.cards[i + 1]!.cardId}
              faceUp={stack.cards[i + 1]!.faceUp}
            />
          )}
          {c.faceUp && <AceLabel cardId={c.cardId} />}
          {i === stack.cards.length - 1 && info && <TopBadges info={info} />}
        </div>
      ))}
      {/* Linked cards like the own (mirrored vertically only: they peek out right as well). */}
      {stack.linked.length > 0 && (
        <div className="linked-col">
          {stack.linked.map((c) => (
            <div
              key={c.uid}
              data-testid={`${halfPrefix(side)}-linked-card`}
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
 * (bottom) edge like the own ones, with the own fan (human 2026-10-25). Like the own cell it
 * never scrolls (human 2026-12-25, divergence #150): the cards shrink to the cell width, tall
 * fans tighten their step (`.battle-fit`, `game.css`).
 */
export function OpponentBattle() {
  const side = useHalfSide();
  const bottom = side === 'bottom';
  const prefix = halfPrefix(side);
  // Re-renders only when the stack order changes; each stack subscribes to its own content.
  const ids = useGameStore(
    useShallow((s) =>
      s.game.players[bottom ? s.seat : s.seat === 0 ? 1 : 0].battleArea.map((x) => x.id),
    ),
  );
  const linked = useGameStore(
    (s) =>
      s.game.players[bottom ? s.seat : s.seat === 0 ? 1 : 0].battleArea.filter(
        (x) => x.linked.length > 0,
      ).length,
  );
  // Experimental (human 2026-12-25, #156): the tamer stacks' count, for the row's layout (`--t`).
  const tamers = useGameStore((s) => {
    const ctx = s.ctx;
    return ctx
      ? s.game.players[bottom ? s.seat : s.seat === 0 ? 1 : 0].battleArea.filter((x) =>
          isTamerStack(x, (id) => resolveGameCard(ctx, id)),
        ).length
      : 0;
  });
  return (
    <GlassTile tone="neutral" className="battle-pane h-full min-w-0">
      <div
        data-testid={`${prefix}-battle`}
        className="battle-fit flex h-full min-h-0 overflow-clip rounded-lg compact:overflow-visible"
      >
        <div
          data-testid={`${prefix}-battle-row`}
          style={{ '--m': ids.length, '--l': linked, '--t': tamers } as CSSProperties}
          className="battle-fit-row tilt-pad flex size-full min-w-0 flex-row flex-nowrap items-end justify-center gap-x-[calc(var(--card-w)*0.3)]"
        >
          {ids.map((id) => (
            <ReadonlyStack key={id} stackId={id} zone="battleArea" />
          ))}
          {ids.length === 0 && (
            <span className="loose-label m-auto text-xs text-white/25 nature:text-white/80">
              {bottom ? 'Battle area' : 'Opponent battle area'}
            </span>
          )}
        </div>
      </div>
    </GlassTile>
  );
}

export function OpponentBreeding() {
  const side = useHalfSide();
  const bottom = side === 'bottom';
  const id = useGameStore(
    (s) => s.game.players[bottom ? s.seat : s.seat === 0 ? 1 : 0].breedingArea?.id ?? null,
  );
  return (
    <GlassTile tone="neutral" className="breeding-pane h-full overflow-visible">
      <div
        data-testid={`${halfPrefix(side)}-breeding`}
        className="fan-fit flex h-full flex-col items-center justify-end-safe p-1.5"
      >
        {id && <ReadonlyStack stackId={id} zone="breedingArea" />}
      </div>
    </GlassTile>
  );
}

/** The other seat's revealed cards for the reveal overlay: read-only, side by side, face up. */
export function OpponentReveal() {
  const reveal = useOpponent('reveal');
  // The card still flying in (`boardUi.revealing`, opponent side; a spectator's bottom half: the
  // `own` side) is laid out but invisible, so the flight can land on it (like `RevealCards`).
  const flightSide = useHalfSide() === 'bottom' ? 'own' : 'opp';
  const revealing = useBoardUi((s) => (s.revealing?.side === flightSide ? s.revealing.uid : null));
  return reveal.map((c, i) => (
    <div
      key={c.uid}
      className={cn(
        i < reveal.length - 1 ? HAND_SLOT : 'shrink-0',
        revealing === c.uid && 'invisible',
      )}
    >
      {/* The overlay lets pointers through; the cards take them (inspect / Target Card). */}
      <div className="pointer-events-auto w-fit drop-shadow-[0_0_10px_rgba(0,0,0,0.75)]">
        <Face card={c} faceUp />
      </div>
    </div>
  ));
}
