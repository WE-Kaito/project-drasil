import {
  isZoneMarker,
  zoneMarkerId,
  type GameState,
  type Highlight,
  type Indicator,
} from '@drasil/shared';
import { useEffect } from 'react';
import { cardRegistry } from '../../../state/cardRegistry';
import { useGameStore } from '../../../state/gameStore';
import { isSettled } from '../../../state/settledEffects';

/**
 * Uids whose card shows the effect beam: one per `effect` highlight. A main-stack card beams on
 * its stack's top card (the old glow lit the whole stack; only the top card is fully visible), a
 * linked card and any other card (hand, reveal, security, either seat) on itself.
 */
export function effectBeamUids(game: GameState): Set<string> {
  const out = new Set<string>();
  for (const h of game.highlights) if (h.kind === 'effect') out.add(beamUidOf(game, h.cardId));
  return out;
}

/** The uid whose card carries the beam for a highlight on `cardId` (its stack's top card). */
function beamUidOf(game: GameState, cardId: string): string {
  for (const p of game.players) {
    const stacks = p.breedingArea ? [...p.battleArea, p.breedingArea] : p.battleArea;
    const stack = stacks.find((s) => s.cards.some((c) => c.uid === cardId));
    if (stack) return stack.cards.at(-1)!.uid;
  }
  return cardId;
}

/**
 * Restarts the CSS animation that `attr` drives on `el` from its first frame: the attribute goes
 * off, one style flush lets the animation (also one on a pseudo-element, or one that already
 * finished) end, and it goes back on with the same value. No React render.
 */
export function restartAttributeAnimation(el: Element, attr: string) {
  const value = el.getAttribute(attr);
  if (value === null) return;
  el.removeAttribute(attr);
  void getComputedStyle(el).animationName;
  void getComputedStyle(el, '::after').animationName;
  el.setAttribute(attr, value);
}

/** The beam colour per beaming uid: effect highlights and effect-indicator sources light blue, attack-indicator sources red (attack wins). */
export function beamKinds(game: GameState): Map<string, BeamKind> {
  const out = new Map<string, BeamKind>();
  for (const uid of effectBeamUids(game)) out.set(uid, 'effect');
  for (const i of game.indicators) {
    const uid = beamUidOf(game, i.fromCardId);
    if (i.kind === 'attack' || !out.has(uid)) out.set(uid, i.kind);
  }
  return out;
}

export type BeamKind = Indicator['kind'];

/** The element carrying a target highlight's glow: the card's stack, or its owner's trash pile. */
function targetGlowOf(game: GameState, cardId: string): Element | null {
  const own = cardRegistry.get(cardId)?.closest('[data-highlight]');
  if (own) return own;
  for (const seat of [0, 1] as const)
    if (game.players[seat].trash.some((c) => c.uid === cardId))
      return (
        cardRegistry.get(zoneMarkerId(seat, 'trash'))?.querySelector('[data-highlight]') ?? null
      );
  return null;
}

/**
 * Target highlight on a single card (human 2026-11-05, divergence #92): the glow goes on the card
 * image itself (`data-card-target`: an outline inside the image box, painted over the sleeve or
 * face and lifted above overlapping neighbours, plus a pulsing outer glow; `game.css`), so it is
 * never clipped by a scrolling / clipping zone and looks the same face up or face down; nothing
 * is revealed. On the board: hand / security / reveal cards of either seat (stack and trash cards
 * keep their stack / pile glow, `targetGlowOf`); in an open card-list dialog: the card's image
 * there, whatever its zone.
 */
function cardTargetHosts(game: GameState, cardId: string): HTMLElement[] {
  const out: HTMLElement[] = [];
  const loose = game.players.some((p) =>
    [p.hand, p.security, p.reveal].some((zone) => zone.some((c) => c.uid === cardId)),
  );
  const board = loose ? cardRegistry.get(cardId) : undefined;
  if (board) out.push(board);
  for (const img of document.querySelectorAll<HTMLElement>(
    `[data-list-uid="${CSS.escape(cardId)}"] > img`,
  ))
    out.push(img);
  return out;
}

/** The element an indicator's target ring goes on: a zone's own element, a card's wrapper. */
function aimHost(id: string): HTMLElement | undefined {
  const el = cardRegistry.get(id);
  if (!el) return undefined;
  return isZoneMarker(id) ? el : (el.parentElement ?? undefined);
}

/**
 * Effect beam (human 2026-10-26): a light-blue beam running around the highlighted card's border
 * while its `effect` highlight lasts. Outside React: the hook subscribes to the store and the card
 * registry and toggles `data-effect-beam` on the registered card image's wrapper (its parent, the
 * same box, which carries the card's rotation / tilt); the beam itself is pure CSS on that
 * wrapper's pseudo-elements (`game.css`). No component renders, so no `Card` commits.
 *
 * Indicators (human 2026-10-27, ADR-050): the beam is also derived from the indicators — the
 * source card of every active indicator beams while it exists, light blue for an effect, red for
 * an attack (`data-beam-kind="attack"`; attack wins when a card is both). Their target (a card
 * wrapper or a whole zone element) gets a short ring pulse in the indicator's colour
 * (`data-aimed="attack|effect"`), restarted for every new indicator on it.
 *
 * Re-triggers: every `addHighlight` / `addIndicator` puts a new object into the state (the relay
 * also restarts / starts its clear timer). A new effect highlight or indicator whose card already
 * beams restarts the beam; a new target highlight ("Target Card", card-list dialogs only,
 * divergence #77) restarts the red glow of its stack or trash pile (`data-highlight`).
 *
 * Snapshots (join / reload / resync, `settledEffects.ts`): indicators and highlights that came
 * with one never restart anything, and their finite animations do not replay: an element aimed
 * only by such indicators gets `data-aim-settled`, a target glow only from such highlights
 * `data-settled` (CSS: no animation, the final static look). A live one on the same element
 * removes the flag and animates as before. The infinite beam is unaffected.
 */
export function useEffectBeams() {
  useEffect(() => {
    let marked = new Set<HTMLElement>();
    let aimed = new Set<HTMLElement>();
    let settledGlows = new Set<Element>();
    let cardGlows = new Set<HTMLElement>();
    const initial = useGameStore.getState().game;
    let seen = new Set<Highlight>(initial.highlights);
    let seenIndicators = new Set<Indicator>(initial.indicators);
    let frame = 0;
    const apply = () => {
      frame = 0;
      const game = useGameStore.getState().game;
      const next = new Map<HTMLElement, BeamKind>();
      for (const [uid, kind] of beamKinds(game)) {
        const host = cardRegistry.get(uid)?.parentElement;
        if (host) next.set(host, kind);
      }
      for (const el of marked)
        if (!next.has(el)) {
          delete el.dataset.effectBeam;
          delete el.dataset.beamKind;
        }
      for (const [el, kind] of next) {
        // A static wrapper (opponent stack cards) becomes the pseudo-elements' containing block.
        if (!marked.has(el))
          el.dataset.effectBeam = getComputedStyle(el).position === 'static' ? 'static' : '';
        if (kind === 'attack') el.dataset.beamKind = 'attack';
        else delete el.dataset.beamKind;
      }
      const nextAimed = new Map<HTMLElement, BeamKind>();
      for (const i of game.indicators) {
        const host = aimHost(i.toCardId);
        if (host && (i.kind === 'attack' || !nextAimed.has(host))) nextAimed.set(host, i.kind);
      }
      for (const el of aimed)
        if (!nextAimed.has(el)) {
          delete el.dataset.aimed;
          delete el.dataset.aimSettled;
        }
      for (const [el, kind] of nextAimed) el.dataset.aimed = kind;
      // Aimed only by indicators from a snapshot: steady ring, no replayed pulse.
      const aimLive = new Set<HTMLElement>();
      for (const i of game.indicators) {
        const host = aimHost(i.toCardId);
        if (host && !isSettled(i)) aimLive.add(host);
      }
      for (const el of nextAimed.keys()) {
        if (aimLive.has(el)) delete el.dataset.aimSettled;
        else el.dataset.aimSettled = '';
      }
      // Target glows only from snapshot highlights: no replayed glow.
      const glows = new Map<Element, boolean>();
      for (const h of game.highlights) {
        if (h.kind !== 'target') continue;
        const glow = targetGlowOf(game, h.cardId);
        if (glow) glows.set(glow, (glows.get(glow) ?? true) && isSettled(h));
      }
      const nextSettledGlows = new Set<Element>();
      for (const [el, settled] of glows) if (settled) nextSettledGlows.add(el);
      for (const el of settledGlows)
        if (!nextSettledGlows.has(el)) el.removeAttribute('data-settled');
      for (const el of nextSettledGlows) el.setAttribute('data-settled', '');

      // Per-card target glow (hand / security / reveal): set outside React, like the beam.
      const nextCardGlows = new Map<HTMLElement, boolean>();
      for (const h of game.highlights) {
        if (h.kind !== 'target') continue;
        for (const host of cardTargetHosts(game, h.cardId))
          nextCardGlows.set(host, (nextCardGlows.get(host) ?? true) && isSettled(h));
      }
      for (const el of cardGlows)
        if (!nextCardGlows.has(el)) {
          delete el.dataset.cardTarget;
          delete el.dataset.cardTargetSettled;
        }
      for (const [el, settled] of nextCardGlows) {
        el.dataset.cardTarget = '';
        if (settled) el.dataset.cardTargetSettled = '';
        else delete el.dataset.cardTargetSettled;
      }

      for (const h of game.highlights) {
        if (seen.has(h) || isSettled(h)) continue;
        if (h.kind === 'effect') {
          const host = cardRegistry.get(beamUidOf(game, h.cardId))?.parentElement;
          if (host && marked.has(host)) restartAttributeAnimation(host, 'data-effect-beam');
        } else {
          // A re-targeted card restarts the glow of its stack (or trash pile, divergence #77).
          const glow = targetGlowOf(game, h.cardId);
          if (glow) restartAttributeAnimation(glow, 'data-highlight');
          for (const card of cardTargetHosts(game, h.cardId))
            if (cardGlows.has(card)) restartAttributeAnimation(card, 'data-card-target');
        }
      }
      for (const i of game.indicators) {
        if (seenIndicators.has(i) || isSettled(i)) continue;
        const host = cardRegistry.get(beamUidOf(game, i.fromCardId))?.parentElement;
        if (host && marked.has(host)) restartAttributeAnimation(host, 'data-effect-beam');
        const target = aimHost(i.toCardId);
        if (target && aimed.has(target)) restartAttributeAnimation(target, 'data-aimed');
      }
      seen = new Set(game.highlights);
      seenIndicators = new Set(game.indicators);
      marked = new Set(next.keys());
      aimed = new Set(nextAimed.keys());
      settledGlows = nextSettledGlows;
      cardGlows = new Set(nextCardGlows.keys());
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(apply);
    };
    apply();
    const offStore = useGameStore.subscribe((s, prev) => {
      if (s.game !== prev.game) schedule();
    });
    const offRegistry = cardRegistry.subscribe(schedule);
    return () => {
      cancelAnimationFrame(frame);
      offStore();
      offRegistry();
      for (const el of marked) {
        delete el.dataset.effectBeam;
        delete el.dataset.beamKind;
      }
      for (const el of aimed) {
        delete el.dataset.aimed;
        delete el.dataset.aimSettled;
      }
      for (const el of settledGlows) el.removeAttribute('data-settled');
      for (const el of cardGlows) {
        delete el.dataset.cardTarget;
        delete el.dataset.cardTargetSettled;
      }
    };
  }, []);
}
