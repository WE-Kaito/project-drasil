import { useEffect, useLayoutEffect, useRef, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { eggSleeveUrl, showCardBackOnError, sleeveUrl } from '../../../../data/sleeves';
import { cardRegistry } from '../../../../state/cardRegistry';
import { useGameStore } from '../../../../state/gameStore';
import { boardUi, useBoardUi, type RevealSource } from '../boardUiStore';
import { useCardFace, type CardFace } from '../cardFace';
import { useGameSession } from '../useGameRelay';
import { SecurityAnimation } from './SecurityAnimation';

/**
 * Timings per source: the flip in the centre (CSS, `game.css`), the pause on the front side, then
 * the flight into the reveal overlay. Deck reveals are 0.3 s quicker than the original 1 s flip; a
 * security reveal keeps the 1 s flip and lingers 0.5 s with the security animation around it.
 */
export const REVEAL_TIMING: Record<RevealSource, { flip: number; linger: number }> = {
  deck: { flip: 700, linger: 0 },
  security: { flip: 1000, linger: 500 },
};
export const REVEAL_FLIGHT_MS = 450;

/**
 * From 1600 px wide (outside compact) the memory bar and the reveal overlay keep a left padding
 * of card height − card width (human 2026-10-26; left since the desktop side swap, 2026-11-06);
 * the flip centres on their axis, i.e. half that padding right of the board centre.
 */
export const WIDE_BAR_QUERY = '(min-width: 1600px) and (min-height: 600px)';

/** Ends reveal `id` only: a later reveal (also of the same card) keeps flying. */
function finish(id: number) {
  if (useBoardUi.getState().revealing?.id === id) boardUi.set({ revealing: null });
}

function Flight({
  id,
  uid,
  source,
  side,
  face,
}: {
  id: number;
  uid: string;
  source: RevealSource;
  side: 'own' | 'opp';
  face: CardFace;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const timing = REVEAL_TIMING[source];

  // Centre on the board (both halves), not the viewport: the card details column is ignored.
  // From 1600 px wide on the memory bar's axis (`WIDE_BAR_QUERY`).
  useLayoutEffect(() => {
    const el = ref.current;
    const board = document.querySelector('[data-testid="game-board"]');
    if (!el || !board) return;
    const r = board.getBoundingClientRect();
    let shift = 0;
    if (window.matchMedia(WIDE_BAR_QUERY).matches) {
      const css = getComputedStyle(board);
      const h = parseFloat(css.getPropertyValue('--card-h'));
      const w = parseFloat(css.getPropertyValue('--card-w'));
      if (h > w) shift = (h - w) / 2;
    }
    el.style.left = `${r.left + r.width / 2 + shift}px`;
    el.style.top = `${r.top + r.height / 2}px`;
  }, []);

  useEffect(() => {
    const el = ref.current;
    const inner = el?.querySelector('.reveal-flip');
    if (!el || !inner) return;
    let flight: Animation | null = null;
    let linger: ReturnType<typeof setTimeout> | null = null;
    // Safety net: a hidden tab may never fire animation events.
    const fallback = setTimeout(
      () => finish(id),
      timing.flip + timing.linger + REVEAL_FLIGHT_MS + 800,
    );

    const fly = () => {
      // FLIP: measure the real card in the reveal overlay (registered, kept invisible meanwhile).
      const target = cardRegistry.get(uid);
      if (!target) return finish(id);
      const from = el.getBoundingClientRect();
      const to = target.getBoundingClientRect();
      const dx = to.left + to.width / 2 - (from.left + from.width / 2);
      const dy = to.top + to.height / 2 - (from.top + from.height / 2);
      const scale = to.width / from.width;
      flight = el.animate(
        [{ transform: 'none' }, { transform: `translate(${dx}px, ${dy}px) scale(${scale})` }],
        { duration: REVEAL_FLIGHT_MS, easing: 'ease-in-out', fill: 'forwards' },
      );
      flight.onfinish = () => finish(id);
      // The security animation stays in the centre: it fades while the card flies off.
      el.querySelector('[data-testid="security-animation"]')?.animate(
        [{ opacity: 1 }, { opacity: 0 }],
        {
          duration: 200,
          fill: 'forwards',
        },
      );
    };
    const flipped = () => {
      if (timing.linger > 0) linger = setTimeout(fly, timing.linger);
      else fly();
    };
    inner.addEventListener('animationend', flipped, { once: true });
    return () => {
      clearTimeout(fallback);
      if (linger) clearTimeout(linger);
      inner.removeEventListener('animationend', flipped);
      flight?.cancel();
    };
  }, [id, uid, timing]);

  // Compact landscape: about a third smaller (human 2026-10-25), it must fit the low viewport.
  return (
    <div
      ref={ref}
      data-testid="reveal-flight"
      data-source={source}
      data-side={side}
      aria-hidden
      className="pointer-events-none fixed top-1/2 left-1/2 z-[60] aspect-[5/7] w-[min(42vw,280px)] -translate-1/2 compact:w-[min(28vw,187px)] [perspective:1200px]"
    >
      {source === 'security' && <SecurityAnimation side={side} />}
      <div
        style={{ '--reveal-flip-ms': `${timing.flip}ms` } as CSSProperties}
        className="reveal-flip relative size-full [transform-style:preserve-3d]"
      >
        <img
          src={face.back}
          alt=""
          data-face="back"
          className="absolute inset-0 size-full rounded-[12px] object-cover [backface-visibility:hidden] [transform:rotateY(180deg)]"
        />
        {/* The front needs a transform of its own (rotateY(0)): Gecko ignores
            `backface-visibility` on an untransformed child of a 3-D context, the mirrored front
            then covers the sleeve for the whole first half of the flip (Chromium shows it). */}
        <img
          src={face.src}
          alt={face.name}
          onError={showCardBackOnError}
          data-face="front"
          className="absolute inset-0 size-full rounded-[12px] object-cover drop-shadow-[0_0_12px_rgba(0,0,0,0.7)] [backface-visibility:hidden] [transform:rotateY(0deg)]"
        />
      </div>
    </div>
  );
}

/**
 * Reveal flight overlay (one element, portal): a card that just entered the reveal area appears
 * big in the centre of the board with a flip (face down → face up), lingers for a security
 * reveal (with the security animation around it), then flies into its slot in the reveal overlay
 * (~450 ms) and unmounts; the real card shows from then on. Driven by `boardUi.revealing`, which
 * the relay hook sets from the applied action stream for either seat's reveal area (never under
 * reduced motion), so the actor, the opponent and spectators all see it. The opponent's card
 * lands in the opponent's revealed cards, with that seat's sleeve on the back.
 */
export function RevealFlight() {
  const uid = useBoardUi((s) => s.revealing?.uid ?? null);
  const source = useBoardUi((s) => s.revealing?.source ?? 'deck');
  const side = useBoardUi((s) => s.revealing?.side ?? 'own');
  const id = useBoardUi((s) => s.revealing?.id ?? 0);
  const face = useCardFace();
  const oppMain = useGameSession((s) => s.topMainSleeveId);
  const oppEgg = useGameSession((s) => s.topEggSleeveId);
  if (!uid) return null;
  // Non-React read (like `localCard`): the card is in the owner's reveal area when the flight starts.
  const { game, seat } = useGameStore.getState();
  const owner = side === 'own' ? seat : seat === 0 ? 1 : 0;
  const card = game.players[owner].reveal.find((c) => c.uid === uid);
  if (!card) return null;
  let f = face(card);
  if (side === 'opp')
    f = { ...f, back: f.card?.cardType === 'Digi-Egg' ? eggSleeveUrl(oppEgg) : sleeveUrl(oppMain) };
  return createPortal(
    <Flight key={id} id={id} uid={uid} source={source} side={side} face={f} />,
    document.body,
  );
}
