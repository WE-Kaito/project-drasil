import type { GameState, Seat } from '@drasil/shared';
import { cardRegistry } from '../../../state/cardRegistry';

/**
 * Draw and hatch flights (human 2026-11-05, divergence #87): a card drawn from a deck slides from
 * the deck pile into its hand; a hatched egg slides from the egg deck up into the breeding area.
 * One imperative overlay layer outside React (like the reveal flight, but without a component):
 * per card a small fixed element of two `<img>` clones animated with WAAPI, removed when done.
 * No React state, no card re-render: the real card (registered in `cardRegistry`) is only hidden
 * by a data attribute (`[data-flight-hidden]`, game.css) until its flight lands.
 *
 * Derived from the applied action stream (`useGameRelay.applyIncoming`): `captureCardFlights`
 * runs after the store took the action but before React committed it (a microtask later), so
 * the source piles are still in the DOM; the flights start in the next animation frame (after
 * the commit, before paint) when the target cards exist. Snapshots (join / reload / resync)
 * bypass `applyIncoming`, so they never fly. Never under reduced motion.
 *
 * Faces never leak: the flight's front is a clone of the landed card's own `<img>`, so it shows
 * exactly what that viewer sees there. It flips (sleeve → face) only when that card is face up
 * for the viewer: the drawer's own hand card and every hatched egg — the opponent's and a
 * spectator's view of a hand card is its sleeve, which slides without a flip.
 */

export const DRAW_FLIGHT_MS = 420;
export const HATCH_FLIGHT_MS = 480;
/** Batch draws (draw N, mulligan): one quick flight per card, staggered. */
export const DRAW_STAGGER_MS = 90;

type Side = 'own' | 'opp';
type Kind = 'draw' | 'hatch';

interface Planned {
  uid: string;
  kind: Kind;
  side: Side;
  /** The source pile's sleeve image at capture time (gone once an emptied pile re-renders). */
  from: DOMRect;
  back: HTMLImageElement;
  delay: number;
}

const SOURCE: Record<Kind, Record<Side, string>> = {
  // `spec-…`: a spectator's bottom half (read-only zones, ADR-081).
  draw: {
    own: '[data-testid="deck"] img, [data-testid="spec-deck-sleeve"]',
    opp: '[data-testid="opp-deck-sleeve"]',
  },
  hatch: {
    own: '[data-testid="egg-deck"] img, [data-testid="spec-eggDeck-sleeve"]',
    opp: '[data-testid="opp-eggDeck-sleeve"]',
  },
};

let layer: HTMLDivElement | null = null;
const running = new Set<() => void>();

function overlay(): HTMLDivElement {
  if (layer?.isConnected) return layer;
  layer = document.createElement('div');
  layer.dataset.testid = 'card-flights';
  layer.className = 'card-flights';
  layer.setAttribute('aria-hidden', 'true');
  document.body.append(layer);
  return layer;
}

/** A clone without registry / test hooks (it must never count as a board card). */
function cleanClone(img: HTMLImageElement): HTMLImageElement {
  const c = img.cloneNode(false) as HTMLImageElement;
  for (const a of ['data-card-uid', 'data-testid', 'data-render-count', 'data-flight-hidden', 'id'])
    c.removeAttribute(a);
  c.className = 'card-flight-face';
  return c;
}

/** First: the cards that just left a deck for the hand, or an egg deck for the breeding area. */
export function captureCardFlights(prev: GameState, next: GameState, viewer: Seat) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const planned: Planned[] = [];
  for (const owner of [viewer, viewer === 0 ? 1 : 0] as const) {
    const before = prev.players[owner];
    const after = next.players[owner];
    const side: Side = owner === viewer ? 'own' : 'opp';
    const plan = (kind: Kind, uids: string[]) => {
      if (uids.length === 0) return;
      const src = document.querySelector<HTMLImageElement>(SOURCE[kind][side]);
      if (!src) return;
      const from = src.getBoundingClientRect();
      uids.forEach((uid, i) =>
        planned.push({ uid, kind, side, from, back: cleanClone(src), delay: i * DRAW_STAGGER_MS }),
      );
    };
    if (after.hand !== before.hand && after.deck !== before.deck) {
      const inHand = new Set(after.hand.map((c) => c.uid));
      plan(
        'draw',
        before.deck.filter((c) => inHand.has(c.uid)).map((c) => c.uid),
      );
    }
    if (after.breedingArea !== before.breedingArea && after.eggDeck !== before.eggDeck) {
      const bred = new Set(after.breedingArea?.cards.map((c) => c.uid));
      plan(
        'hatch',
        before.eggDeck.filter((c) => bred.has(c.uid)).map((c) => c.uid),
      );
    }
  }
  if (planned.length > 0) requestAnimationFrame(() => planned.forEach(fly));
}

/** Last / Invert / Play for one card: from the pile's rect to the landed card's. */
function fly(p: Planned) {
  const target = cardRegistry.get(p.uid);
  if (!(target instanceof HTMLImageElement) || !target.isConnected) return;
  const to = target.getBoundingClientRect();
  // The visible size (a scaled fit, the tilt's projection); for a rotated card (the compact hand
  // arch) its layout size, as the box of a rotated card is larger than the card.
  const ow = target.offsetWidth;
  const oh = target.offsetHeight;
  const rotated = ow > 0 && oh > 0 && Math.abs(to.width / to.height - ow / oh) > 0.03;
  const w = rotated ? ow : to.width;
  const h = rotated ? oh : to.height;
  if (w === 0 || h === 0) return;
  const flip = target.dataset.faceUp === 'true';
  const duration = p.kind === 'hatch' ? HATCH_FLIGHT_MS : DRAW_FLIGHT_MS;

  const el = document.createElement('div');
  el.className = 'card-flight';
  el.dataset.testid = 'card-flight';
  el.dataset.kind = p.kind;
  el.dataset.side = p.side;
  el.dataset.flip = String(flip);
  el.style.width = `${w}px`;
  el.style.height = `${h}px`;
  el.style.left = `${to.left + to.width / 2 - w / 2}px`;
  el.style.top = `${to.top + to.height / 2 - h / 2}px`;
  const inner = document.createElement('div');
  inner.className = 'card-flight-inner';
  const front = cleanClone(target);
  if (flip) {
    p.back.classList.add('card-flight-back');
    inner.append(p.back);
  }
  inner.append(front);
  el.append(inner);
  overlay().append(el);
  target.dataset.flightHidden = '';

  const dx = p.from.left + p.from.width / 2 - (to.left + to.width / 2);
  const dy = p.from.top + p.from.height / 2 - (to.top + to.height / 2);
  const timing = { duration, delay: p.delay, easing: 'cubic-bezier(0.3, 0, 0.2, 1)' } as const;
  const slide = el.animate(
    [
      { transform: `translate(${dx}px, ${dy}px) scale(${p.from.width / w}, ${p.from.height / h})` },
      { transform: 'none' },
    ],
    { ...timing, fill: 'backwards' },
  );
  // A quick flip during the second half of the slide (sleeve → face).
  if (flip)
    inner.animate(
      [
        { transform: 'rotateY(180deg)' },
        { transform: 'rotateY(180deg)', offset: 0.4 },
        { transform: 'rotateY(0deg)' },
      ],
      { ...timing, fill: 'backwards' },
    );

  const done = () => {
    if (!running.delete(done)) return;
    clearTimeout(fallback);
    el.remove();
    delete target.dataset.flightHidden;
  };
  running.add(done);
  // Safety net: a hidden tab may never finish the animation.
  const fallback = setTimeout(done, p.delay + duration + 800);
  slide.finished.then(done, done);
}

/** Ends every running flight at once (game end / restart). */
export function cancelCardFlights() {
  for (const done of [...running]) done();
}
