import {
  faBookOpen,
  faEgg,
  faEye,
  faShieldHalved,
  faTrashCan,
} from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useRef } from 'react';
import { cn } from '@/lib/utils';
import { eggSleeveUrl, sleeveUrl } from '../../../../data/sleeves';
import { useGameStore } from '../../../../state/gameStore';
import { GlassButton } from '../../../atoms/GlassButton';
import { boardUi, useBoardUi } from '../boardUiStore';
import { fitsPile } from '../cardFace';
import { pileTarget, type DragSource } from '../dnd/dropModel';
import { DropZone } from '../dnd/DropZone';
import { useGameRelay, useGameSession } from '../useGameRelay';
import { BoardCard, UnderEdge } from './BoardCard';
import { HAND_SLOT } from './Hand';
import { useSecuritySlide } from './securitySlide';

/**
 * Pile type guard (divergence #95): a dragged card that may not go into this deck pile (an egg
 * over the deck, a non-egg over the egg deck) gets no drop hint there. Stack drags are rejected by
 * every deck pile anyway (`dropToAction`).
 */
const allowsInto = (zone: 'deck' | 'eggDeck') => (source: DragSource) =>
  source.kind !== 'card' || fitsPile([source.uid], zone);

const pileImg = 'field-card block h-(--card-h) w-(--card-w) rounded-[5px] object-cover select-none';

const useStarted = () => useGameStore((s) => s.bootStage === 3);

/**
 * Count of a pile as a small static badge over the card (revision 5: piles are one card high).
 * Compact landscape: smaller, for the small side-column piles; `above` (egg deck, deck; human
 * 2026-11-05): a plain centred number above the pile, no badge.
 */
export const COUNT_BADGE_COMPACT =
  'compact:-right-0.5 compact:-bottom-0.5 compact:min-w-4 compact:px-0.5 compact:text-[10px] compact:leading-4';

/** Compact: the count as plain text in its own line above the pile (`--pile-count-h`). */
export const COUNT_ABOVE_COMPACT =
  'compact:static compact:h-(--pile-count-h) compact:min-w-0 compact:rounded-none compact:border-0 compact:bg-transparent compact:p-0 compact:text-[10px] compact:leading-(--pile-count-h)';

function CountBadge({
  testId,
  count,
  above = false,
}: {
  testId: string;
  count: number;
  above?: boolean;
}) {
  return (
    <span
      data-testid={testId}
      className={cn(
        'pointer-events-none absolute right-0.5 bottom-0.5 z-10 grid min-w-6 place-items-center rounded-full border border-sky-300/50 bg-black/75 px-1 font-awsum text-xs leading-5 text-[ghostwhite]',
        above ? COUNT_ABOVE_COMPACT : COUNT_BADGE_COMPACT,
      )}
    >
      {count}
    </span>
  );
}

/**
 * The "under" zone of a deck pile (legacy DeckBottomZone): the lowest 22 % of the pile, like the
 * under zone of a stack. It overlaps the pile's top zone; the smaller rect wins the collision.
 * Compact landscape (human 2026-11-05): it also takes the free space below the small pile
 * (`--pile-leeway`) at the sub-column's width, an easy target for "to the bottom of the deck";
 * still smaller than the pile's top zone, so it keeps winning the overlap.
 */
function UnderZone({ zone }: { zone: 'deck' | 'eggDeck' }) {
  return (
    <DropZone
      target={{ kind: 'pile', zone, position: 'bottom' }}
      allows={allowsInto(zone)}
      data-testid={`${zone}-bottom`}
      aria-label={`${zone === 'deck' ? 'Deck' : 'Egg deck'} bottom`}
      className="drop-hint pointer-events-none absolute inset-x-0 bottom-0 h-[calc(var(--card-h)*0.22)] rounded-b-[5px] compact:static compact:-mt-[calc(var(--card-h)*0.22)] compact:h-[calc(var(--card-h)*0.22+var(--pile-leeway))] compact:w-full compact:shrink-0"
    />
  );
}

/** A deck / egg deck pile: compact, a column of count, pile and the bottom zone with its leeway. */
const PILE_COLUMN = 'relative compact:flex compact:w-full compact:flex-col compact:items-center';

/**
 * Legacy PlayerDeck: click draws; deck top / bottom drops. Outside compact a small glass button in
 * the pile's bottom-left corner reveals the top card (legacy DeckUtilButtons' reveal; human
 * 2026-10-27: moved onto the deck, the tools column is gone, mill stays in the deck menu). Not a
 * drop zone and not inside the draw button, so drops (rect collisions), the draw click and the
 * deck menu are unaffected. Compact landscape: a small pile right of the egg deck below the
 * breeding area, its count above it (human 2026-11-05).
 */
export function DeckPile() {
  const count = useGameStore((s) => s.deck.length);
  const seat = useGameStore((s) => s.seat);
  const opponentRevealing = useGameStore(
    (s) => s.game.players[s.seat === 0 ? 1 : 0].reveal.length > 0,
  );
  const started = useStarted();
  const sleeve = useGameSession((s) => s.mainSleeveId);
  const { sendAction } = useGameRelay();
  return (
    <div data-menu="deck" className={PILE_COLUMN}>
      <CountBadge testId="deck-count" count={count} above />
      <DropZone
        target={{ kind: 'pile', zone: 'deck', position: 'top' }}
        allows={allowsInto('deck')}
        className="drop-hint rounded-[6px]"
      >
        <button
          type="button"
          aria-label="Deck"
          title="Draw a card"
          data-testid="deck"
          data-has-under={count > 1 || undefined}
          disabled={!started}
          onClick={() => count > 0 && sendAction({ type: 'draw', seat })}
          className="relative block cursor-pointer rounded-[5px] disabled:cursor-not-allowed"
        >
          {count > 0 ? (
            <img src={sleeveUrl(sleeve)} alt="" draggable={false} className={pileImg} />
          ) : (
            <span
              data-testid="egg-deck-empty"
              className="grid h-(--card-h) w-(--card-w) place-items-center rounded-[5px] border border-dashed border-white/20 text-white/30"
            >
              <FontAwesomeIcon icon={faEgg} />
            </span>
          )}
          {count > 1 && <UnderEdge />}
        </button>
      </DropZone>
      <UnderZone zone="deck" />
      {count > 0 && (
        <GlassButton
          blur={false}
          size="icon"
          aria-label="Reveal top deck card"
          title="Reveal the top card of your deck"
          data-testid="deck-reveal"
          disabled={!started || opponentRevealing}
          className="absolute bottom-1 left-1 z-10 size-6 text-[11px] max-sm:min-h-6 max-sm:min-w-6 md:size-7 md:text-xs compact:hidden"
          onClick={() => sendAction({ type: 'revealFromDeck', seat, position: 'top' })}
        >
          <FontAwesomeIcon icon={faBookOpen} />
        </GlassButton>
      )}
    </div>
  );
}

/**
 * Legacy PlayerEggDeck: click hatches into the breeding area — only while that area is empty
 * (human 2026-11-05, divergence #88; a UI guard, not a reducer rule: dragging an egg card there
 * stays unrestricted). Compact landscape: a small pile left of the deck below the breeding area,
 * its count above it (human 2026-11-05). Its menu (`eggDeck`): "Look at top card" only (#120).
 */
export function EggPile() {
  const count = useGameStore((s) => s.eggDeck.length);
  const breedingOccupied = useGameStore((s) => s.breedingArea !== null);
  const seat = useGameStore((s) => s.seat);
  const started = useStarted();
  const sleeve = useGameSession((s) => s.eggSleeveId);
  const { sendAction } = useGameRelay();
  return (
    <div data-menu="eggDeck" className={PILE_COLUMN}>
      <CountBadge testId="eggDeck-count" count={count} above />
      <DropZone
        target={{ kind: 'pile', zone: 'eggDeck', position: 'top' }}
        allows={allowsInto('eggDeck')}
        className="drop-hint rounded-[6px]"
      >
        <button
          type="button"
          aria-label="Egg deck"
          title="Hatch"
          data-testid="egg-deck"
          data-has-under={count > 1 || undefined}
          disabled={!started || count === 0 || breedingOccupied}
          onClick={() => sendAction({ type: 'hatch', seat })}
          className="relative block cursor-pointer rounded-[5px] disabled:cursor-not-allowed"
        >
          {count > 0 ? (
            <img src={eggSleeveUrl(sleeve)} alt="" draggable={false} className={pileImg} />
          ) : (
            <span
              data-testid="egg-deck-empty"
              className="grid h-(--card-h) w-(--card-w) place-items-center rounded-[5px] border border-dashed border-white/20 text-white/30"
            >
              <FontAwesomeIcon icon={faEgg} />
            </span>
          )}
          {count > 1 && <UnderEdge />}
        </button>
      </DropZone>
      <UnderZone zone="eggDeck" />
    </div>
  );
}

/** Legacy PlayerTrash: top card (draggable), count badge; click opens the trash dialog. */
export function TrashPile() {
  const trash = useGameStore((s) => s.trash);
  // "Target Card" on a trash card (dialog only, divergence #77) glows on the pile.
  const targeted = useGameStore((s) =>
    s.highlights.some((h) => h.kind === 'target' && s.trash.some((c) => c.uid === h.cardId)),
  );
  const top = trash.at(-1);
  return (
    <div
      data-menu="trash"
      data-highlight={targeted ? 'target' : undefined}
      className="trash-pile relative"
    >
      <DropZone
        target={{ kind: 'pile', zone: 'trash', position: 'top' }}
        data-testid="trash"
        aria-label="Trash"
        role="button"
        tabIndex={0}
        title="Open trash"
        onClick={() => boardUi.set({ trashOpen: true })}
        onKeyDown={(e) => e.key === 'Enter' && boardUi.set({ trashOpen: true })}
        className="drop-hint cursor-pointer rounded-[6px]"
      >
        {top ? (
          <BoardCard
            card={top}
            source={{ kind: 'card', uid: top.uid, zone: 'trash' }}
            field
            under={trash.length > 1}
          />
        ) : (
          <span
            data-testid="trash-empty"
            className="grid h-(--card-h) w-(--card-w) place-items-center rounded-[5px] border border-dashed border-white/20 text-white/30"
          >
            <FontAwesomeIcon icon={faTrashCan} />
          </span>
        )}
      </DropZone>
      <CountBadge testId="trash-count" count={trash.length} />
    </div>
  );
}

/**
 * Security (revisions 3–5): the face-down cards stand upright in one left-aligned row; the top
 * card (`security[0]`) is the leftmost and fully visible, every card under it peeks out to its
 * right with a loose offset that tightens (flex shrink) once the cell is full. Like a stack it has
 * exactly two drop zones: the pile itself (= on top) and its under zone, which for security lies
 * to the RIGHT of the pile (= bottom). The field around them is not a drop zone. The legacy APNG
 * plays around the big card when the top card is revealed (`RevealFlight`), not on the pile.
 * Cards drag and have their own menu; the pile menu (right-click anywhere in the cell) is
 * Shuffle / Look at stack.
 *
 * Compact landscape (ADR-041, human 2026-10-25): the same pile as a column in the field's right
 * column, the cards turned sideways (90°, landscape) and sized to the column width
 * (`security-side` on the cell rebinds `--card-w` / `--card-h` to the turned card): the top card
 * at the top, every card under it peeks out BELOW with a loose-then-tightening offset, and the
 * under zone lies below the pile.
 */
export function SecurityPile() {
  const security = useGameStore((s) => s.security);
  const seat = useGameStore((s) => s.seat);
  const peek = useBoardUi((s) => s.securityPeek);
  const { sendAction } = useGameRelay();
  const row = useRef<HTMLDivElement>(null);
  // The cards under a removed top card slide up into place (`securitySlide.ts`).
  useSecuritySlide('own', row, security);
  // DOM order bottom → top; `flex-row-reverse` puts the top card (last in the DOM, painted last) left.
  const bottomUp = [...security].reverse();
  return (
    <div
      data-menu="security"
      role="region"
      aria-label="Security"
      data-testid="security"
      data-peek={peek}
      className="relative flex size-full min-h-0 flex-col items-center overflow-hidden rounded-lg p-1.5 compact:p-1"
    >
      <DropZone
        target={{ kind: 'security', position: 'top' }}
        data-testid="security-pile"
        aria-label="Security pile"
        className="drop-hint flex h-fit max-h-full min-h-0 w-(--card-h) shrink rounded-[6px]"
      >
        {security.length === 0 ? (
          <span className="grid h-(--card-w) w-(--card-h) place-items-center rounded-[5px] border border-dashed border-white/20 text-[10px] text-white/35 compact:text-[9px]">
            Security
          </span>
        ) : (
          <div
            ref={row}
            data-testid="security-row"
            data-security-zone="own"
            className="flex min-h-0 w-full flex-col-reverse"
          >
            {bottomUp.map((card, i) => {
              const top = i === bottomUp.length - 1;
              const shown = peek || card.faceUp;
              return (
                <div
                  key={card.uid}
                  data-testid="security-slot"
                  data-security-uid={card.uid}
                  data-security-top={top || undefined}
                  className={
                    top
                      ? 'relative h-(--card-w) w-(--card-h) shrink-0'
                      : // A height (not a basis): the fit-content pile measures its column by the
                        // heights of the turned cards.
                        'relative h-[calc(var(--card-w)*0.3)] min-h-0 w-(--card-h) shrink'
                  }
                >
                  {/* `security-turn` (game.css): turned 90°, anchored to the slot bottom. */}
                  <BoardCard
                    card={card}
                    source={{ kind: 'card', uid: card.uid, zone: 'security' }}
                    menu="securityCard"
                    faceUp={shown}
                    field
                    under={i > 0}
                    className="security-turn absolute top-0 right-0"
                  />
                </div>
              );
            })}
          </div>
        )}
      </DropZone>
      {security.length > 0 && (
        <DropZone
          target={{ kind: 'security', position: 'bottom' }}
          data-testid="security-under"
          aria-label="Under the security stack"
          className="drop-hint h-[calc(var(--card-w)*0.5)] w-(--card-h) shrink-0 rounded-[6px] border border-dashed border-transparent data-[drop]:border-sky-200/30"
        />
      )}
      <span
        data-testid="security-count"
        className="pointer-events-none absolute right-1 bottom-1 z-30 grid min-w-6 place-items-center rounded-full border border-sky-300/60 bg-black/75 px-1 font-awsum text-xs leading-6 text-[#5ba2cb] compact:right-0.5 compact:bottom-0.5 compact:min-w-4 compact:px-0.5 compact:text-[10px] compact:leading-4"
      >
        {security.length}
      </span>
      {security.length > 0 && (
        // Outside compact (human 2026-10-26): reveals the top card like the card menu's "Reveal".
        // Not a drop zone and not a card, so drops (rect collisions) and the pile menu are unaffected.
        <GlassButton
          blur={false}
          size="icon"
          aria-label="Reveal top security card"
          title="Reveal the top card of your security stack"
          data-testid="security-reveal"
          className="absolute bottom-1 left-1 z-30 size-6 text-[11px] max-sm:min-h-6 max-sm:min-w-6 md:size-7 md:text-xs compact:hidden"
          onClick={() =>
            sendAction({
              type: 'moveCard',
              seat,
              uid: security[0]!.uid,
              to: pileTarget('reveal', 'top'),
            })
          }
        >
          <FontAwesomeIcon icon={faShieldHalved} />
        </GlassButton>
      )}
      {peek && (
        <FontAwesomeIcon
          icon={faEye}
          aria-label="Looking at the stack"
          data-testid="security-peek"
          className="pointer-events-none absolute top-1 right-1 z-30 text-sm compact:top-0.5 compact:right-0.5 compact:text-[10px] text-[ghostwhite] drop-shadow-[0_0_4px_#DCB415]"
        />
      )}
    </div>
  );
}

/**
 * The own revealed cards for the reveal overlay (`RevealOverlay`, legacy RevealArea): face up,
 * side by side, moved on manually (drag or menu). Once they no longer fit every card but the last
 * overlaps the next one (like the hand). The card that is still flying in (`boardUi.revealing`) is
 * laid out but invisible, so the flight can land on it.
 */
export function RevealCards() {
  const reveal = useGameStore((s) => s.reveal);
  const revealing = useBoardUi((s) => s.revealing?.uid ?? null);
  return reveal.map((card, i) => (
    <BoardCard
      key={card.uid}
      card={card}
      source={{ kind: 'card', uid: card.uid, zone: 'reveal' }}
      menu="reveal"
      className={cn(
        'pointer-events-auto drop-shadow-[0_0_10px_rgba(0,0,0,0.75)] hover:z-20',
        i < reveal.length - 1 && HAND_SLOT,
        revealing === card.uid && 'invisible',
      )}
    />
  ));
}
