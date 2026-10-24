import {
  faChevronLeft,
  faChevronRight,
  faEye,
  faShield,
  faTrashCan,
  faTrashArrowUp,
} from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useEffect, useRef } from 'react';
import { eggSleeveUrl, sleeveUrl } from '../../../../data/sleeves';
import { useGameStore } from '../../../../state/gameStore';
import { GlassButton } from '../../../atoms/GlassButton';
import { boardUi, useBoardUi } from '../boardUiStore';
import { DropZone } from '../dnd/DropZone';
import { useGameRelay, useGameSession } from '../useGameRelay';
import { BoardCard } from './BoardCard';

const pileImg =
  'block h-(--card-h) w-(--card-w) rounded-[5px] object-cover select-none drop-shadow-[0_0_2px_black]';

const useStarted = () => useGameStore((s) => s.bootStage === 3);

/** Count of a pile as a small static badge over the card (revision 5: piles are one card high). */
function CountBadge({ testId, count }: { testId: string; count: number }) {
  return (
    <span
      data-testid={testId}
      className="pointer-events-none absolute right-0.5 bottom-0.5 z-10 grid min-w-6 place-items-center rounded-full border border-sky-300/50 bg-black/75 px-1 font-awsum text-xs leading-5 text-[ghostwhite]"
    >
      {count}
    </span>
  );
}

/**
 * The "under" zone of a deck pile (legacy DeckBottomZone): the lowest 22 % of the pile, like the
 * under zone of a stack. It overlaps the pile's top zone; the smaller rect wins the collision.
 */
function UnderZone({ zone }: { zone: 'deck' | 'eggDeck' }) {
  return (
    <DropZone
      target={{ kind: 'pile', zone, position: 'bottom' }}
      data-testid={`${zone}-bottom`}
      aria-label={`${zone === 'deck' ? 'Deck' : 'Egg deck'} bottom`}
      className="drop-hint pointer-events-none absolute inset-x-0 bottom-0 h-[calc(var(--card-h)*0.22)] rounded-b-[5px]"
    />
  );
}

/** Legacy PlayerDeck: click draws; deck top / bottom drops. The utility buttons are `DeckTools`. */
export function DeckPile() {
  const count = useGameStore((s) => s.deck.length);
  const seat = useGameStore((s) => s.seat);
  const started = useStarted();
  const sleeve = useGameSession((s) => s.mainSleeveId);
  const { sendAction } = useGameRelay();
  return (
    <div data-menu="deck" className="relative">
      <DropZone
        target={{ kind: 'pile', zone: 'deck', position: 'top' }}
        className="drop-hint rounded-[6px]"
      >
        <button
          type="button"
          aria-label="Deck"
          title="Draw a card"
          data-testid="deck"
          disabled={!started}
          onClick={() => count > 0 && sendAction({ type: 'draw', seat })}
          className="block cursor-pointer rounded-[5px] disabled:cursor-not-allowed"
        >
          {count > 0 ? (
            <img src={sleeveUrl(sleeve)} alt="" draggable={false} className={pileImg} />
          ) : (
            <span className="block h-(--card-h) w-(--card-w) rounded-[5px] border border-dashed border-white/20" />
          )}
        </button>
      </DropZone>
      <UnderZone zone="deck" />
      <CountBadge testId="deck-count" count={count} />
    </div>
  );
}

const toolClass =
  'size-[22px] text-[10px] max-sm:min-h-[22px] max-sm:min-w-[22px] sm:size-6 sm:text-xs md:size-7';

/**
 * Legacy DeckUtilButtons as a narrow vertical column between hand and deck (human 2026-10-24):
 * reveal the top card, top card → trash, top card → security.
 */
export function DeckTools() {
  const count = useGameStore((s) => s.deck.length);
  const seat = useGameStore((s) => s.seat);
  const opponentRevealing = useGameStore(
    (s) => s.game.players[s.seat === 0 ? 1 : 0].reveal.length > 0,
  );
  const started = useStarted();
  const { sendAction } = useGameRelay();
  const off = !started || count === 0;
  return (
    <div
      role="group"
      aria-label="Deck tools"
      className="flex flex-col items-center justify-center gap-0.5"
    >
      <GlassButton
        blur={false}
        size="icon"
        className={toolClass}
        aria-label="Reveal top card"
        title="Reveal the top card of your deck"
        disabled={off || opponentRevealing}
        onClick={() => sendAction({ type: 'revealFromDeck', seat, position: 'top' })}
      >
        <FontAwesomeIcon icon={faEye} />
      </GlassButton>
      <GlassButton
        blur={false}
        size="icon"
        className={toolClass}
        aria-label="Top card to trash"
        title="Send top card from your deck to Trash"
        disabled={off}
        onClick={() => sendAction({ type: 'deckTopToTrash', seat })}
      >
        <FontAwesomeIcon icon={faTrashArrowUp} />
      </GlassButton>
      <GlassButton
        blur={false}
        size="icon"
        className={toolClass}
        aria-label="Top card to security"
        title="Send top card from your deck to Security Stack"
        disabled={off}
        onClick={() => sendAction({ type: 'deckTopToSecurity', seat })}
      >
        <FontAwesomeIcon icon={faShield} />
      </GlassButton>
    </div>
  );
}

/** Legacy PlayerEggDeck: click hatches into the breeding area. */
export function EggPile() {
  const count = useGameStore((s) => s.eggDeck.length);
  const seat = useGameStore((s) => s.seat);
  const started = useStarted();
  const sleeve = useGameSession((s) => s.eggSleeveId);
  const { sendAction } = useGameRelay();
  return (
    <div className="relative">
      <DropZone
        target={{ kind: 'pile', zone: 'eggDeck', position: 'top' }}
        className="drop-hint rounded-[6px]"
      >
        <button
          type="button"
          aria-label="Egg deck"
          title="Hatch"
          data-testid="egg-deck"
          disabled={!started || count === 0}
          onClick={() => sendAction({ type: 'hatch', seat })}
          className="block cursor-pointer rounded-[5px] disabled:cursor-not-allowed"
        >
          {count > 0 ? (
            <img src={eggSleeveUrl(sleeve)} alt="" draggable={false} className={pileImg} />
          ) : (
            <span className="block h-(--card-h) w-(--card-w) rounded-[5px] border border-dashed border-white/20" />
          )}
        </button>
      </DropZone>
      <UnderZone zone="eggDeck" />
      <CountBadge testId="eggDeck-count" count={count} />
    </div>
  );
}

/** Legacy PlayerTrash: top card (draggable), count badge; click opens the trash dialog. */
export function TrashPile() {
  const trash = useGameStore((s) => s.trash);
  const top = trash.at(-1);
  return (
    <div data-menu="trash" className="relative">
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
          <BoardCard card={top} source={{ kind: 'card', uid: top.uid, zone: 'trash' }} />
        ) : (
          <span className="grid h-(--card-h) w-(--card-w) place-items-center rounded-[5px] border border-dashed border-white/20 text-white/30">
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
 */
export function SecurityPile() {
  const security = useGameStore((s) => s.security);
  const peek = useBoardUi((s) => s.securityPeek);
  // DOM order bottom → top; `flex-row-reverse` puts the top card (last in the DOM, painted last) left.
  const bottomUp = [...security].reverse();
  return (
    <div
      data-menu="security"
      role="region"
      aria-label="Security"
      data-testid="security"
      data-peek={peek}
      className="relative flex size-full min-w-0 items-center overflow-hidden rounded-lg p-1.5"
    >
      <DropZone
        target={{ kind: 'security', position: 'top' }}
        data-testid="security-pile"
        aria-label="Security pile"
        className="drop-hint flex h-(--card-h) w-fit max-w-full min-w-0 shrink rounded-[6px]"
      >
        {security.length === 0 ? (
          <span className="grid h-(--card-h) w-(--card-w) place-items-center rounded-[5px] border border-dashed border-white/20 text-[10px] text-white/35">
            Security
          </span>
        ) : (
          <div
            data-testid="security-row"
            className="flex h-full min-w-0 flex-row-reverse items-center justify-end"
          >
            {bottomUp.map((card, i) => {
              const top = i === bottomUp.length - 1;
              const shown = peek || card.faceUp;
              return (
                <div
                  key={card.uid}
                  data-testid="security-slot"
                  data-security-top={top || undefined}
                  className={
                    top
                      ? 'relative h-(--card-h) w-(--card-w) shrink-0'
                      : // A width (not a basis): the fit-content pile measures its row by the items' widths.
                        'relative h-(--card-h) w-[calc(var(--card-w)*0.45)] min-w-0 shrink'
                  }
                >
                  <BoardCard
                    card={card}
                    source={{ kind: 'card', uid: card.uid, zone: 'security' }}
                    menu="securityCard"
                    faceUp={shown}
                    className="absolute top-0 right-0"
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
          className="drop-hint h-(--card-h) w-[calc(var(--card-w)*0.5)] shrink-0 rounded-[6px] border border-dashed border-transparent data-[drop]:border-sky-200/30"
        />
      )}
      <span
        data-testid="security-count"
        className="pointer-events-none absolute right-1 bottom-1 z-30 grid min-w-6 place-items-center rounded-full border border-sky-300/60 bg-black/75 px-1 font-awsum text-xs leading-6 text-[#5ba2cb]"
      >
        {security.length}
      </span>
      {peek && (
        <FontAwesomeIcon
          icon={faEye}
          aria-label="Looking at the stack"
          data-testid="security-peek"
          className="pointer-events-none absolute top-1 right-1 z-30 text-sm text-[ghostwhite] drop-shadow-[0_0_4px_#DCB415]"
        />
      )}
    </div>
  );
}

/**
 * Legacy RevealArea: revealed cards face up, moved on manually (drag or menu). One card per slide
 * in a snap carousel with prev / next once more than one card is revealed. The card that is still
 * flying in (`boardUi.revealing`) is laid out but invisible, so the flight can land on it.
 */
export function RevealArea() {
  const reveal = useGameStore((s) => s.reveal);
  const revealing = useBoardUi((s) => s.revealing?.uid ?? null);
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = scroller.current;
    if (!el || !revealing) return;
    const slide = el.querySelector<HTMLElement>(`[data-slide="${revealing}"]`);
    if (slide) el.scrollLeft = slide.offsetLeft - el.offsetLeft;
  }, [revealing, reveal]);

  const step = (dir: -1 | 1) =>
    scroller.current?.scrollBy({ left: dir * scroller.current.clientWidth, behavior: 'smooth' });

  return (
    <DropZone
      target={{ kind: 'pile', zone: 'reveal', position: 'top' }}
      role="region"
      aria-label="Reveal"
      data-testid="reveal"
      className="drop-hint relative size-full rounded-lg"
    >
      {reveal.length === 0 ? (
        <span className="grid size-full place-items-center text-xs text-white/35">Reveal</span>
      ) : (
        <div
          ref={scroller}
          className="reveal-scroll flex size-full snap-x snap-mandatory overflow-x-auto overscroll-x-contain [container-type:size]"
        >
          {reveal.map((card) => (
            <div
              key={card.uid}
              data-slide={card.uid}
              // Cards shrink to the cell height when the reveal cell is shorter than a card.
              className="flex size-full shrink-0 snap-center items-center justify-center [--card-h:min(var(--board-card-h),calc(100cqh_-_0.25rem))] [--card-w:calc(var(--card-h)*0.714)]"
            >
              <BoardCard
                card={card}
                source={{ kind: 'card', uid: card.uid, zone: 'reveal' }}
                menu="reveal"
                className={revealing === card.uid ? 'invisible' : undefined}
              />
            </div>
          ))}
        </div>
      )}
      {reveal.length > 1 && (
        <>
          {/* Flat full-height side strips (human 2026-10-24) in the leftover space beside the card;
              `-0.5` reaches the cell edges (the tile pads the zone by 2 px). */}
          <button
            type="button"
            aria-label="Previous revealed card"
            data-testid="reveal-prev"
            className="absolute -top-0.5 -bottom-0.5 -left-0.5 rounded-l-md z-10 grid w-3.5 place-items-center text-[11px] text-white/55 drop-shadow-[0_0_2px_black] transition-colors hover:bg-white/10 hover:text-white"
            onClick={() => step(-1)}
          >
            <FontAwesomeIcon icon={faChevronLeft} />
          </button>
          <button
            type="button"
            aria-label="Next revealed card"
            data-testid="reveal-next"
            className="absolute -top-0.5 -right-0.5 -bottom-0.5 rounded-r-md z-10 grid w-3.5 place-items-center text-[11px] text-white/55 drop-shadow-[0_0_2px_black] transition-colors hover:bg-white/10 hover:text-white"
            onClick={() => step(1)}
          >
            <FontAwesomeIcon icon={faChevronRight} />
          </button>
          <span
            data-testid="reveal-count"
            className="pointer-events-none absolute bottom-0.5 left-1/2 z-10 -translate-x-1/2 rounded bg-black/60 px-1 text-[10px]"
          >
            {reveal.length}
          </span>
        </>
      )}
    </DropZone>
  );
}
