import {
  battleAreaClearTargets,
  battleAreaModifierTargets,
  hasModifierMenu,
  resolveGameCard,
  type LogEvent,
  type MoveTarget,
  type Seat,
} from '@drasil/shared';
import {
  faArrowDown,
  faArrowUp,
  faArrowsUpDownLeftRight,
  faBolt,
  faBurst,
  faCircleDot,
  faCrosshairs,
  faDumbbell,
  faEraser,
  faEye,
  faEyeSlash,
  faFire,
  faHandBackFist,
  faLayerGroup,
  faMagnifyingGlass,
  faShield,
  faShuffle,
  faSliders,
  faTrashCan,
  faWandMagicSparkles,
} from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import type { GlassMenuAction, GlassMenuEntry } from '../../../atoms/GlassMenu';
import type { ClientAction } from '../../../../colyseus/relayTypes';
import { useGameStore } from '../../../../state/gameStore';
import { boardUi, useBoardUi } from '../boardUiStore';
import { fitsPile } from '../cardFace';
import { cardMove, cardsMove, pileTarget } from '../dnd/dropModel';
import { pilePeek, usePilePeek, type PeekPile } from '../pilePeek';
import { targetingStore } from '../targeting/targeting';

export type MenuKind =
  | 'hand'
  | 'field'
  | 'linked'
  | 'deck'
  /** The own egg deck: only "Look at top card" (human 2026-11-11, divergence #120). */
  | 'eggDeck'
  | 'security'
  | 'securityCard'
  | 'trash'
  | 'reveal'
  /** Empty space of the own battle area (stacks keep their `field` menu). */
  | 'battle'
  /** Any card of the other seat, face up or down (human 2026-11-05): Target Card only. */
  | 'opp'
  /** The other seat's trash pile: Open Trash (read-only dialog). */
  | 'oppTrash';

export interface MenuTarget {
  kind: MenuKind;
  uid?: string;
  stackId?: string;
}

type Send = (action: ClientAction) => void;
type Log = (event: LogEvent) => void;

const icon = (i: Parameters<typeof FontAwesomeIcon>[0]['icon']) => <FontAwesomeIcon icon={i} />;

/**
 * "Show Stack" of the own hand / security (human 2026-11-05, divergence #90): the whole zone in
 * the card-list dialog, the same row as a field card's "Show Stack".
 */
const showZoneEntry = (zone: 'hand' | 'security'): GlassMenuAction => ({
  id: 'stack',
  label: 'Show Stack',
  icon: icon(faMagnifyingGlass),
  separatorBefore: true,
  onSelect: () => boardUi.set({ zoneDialog: zone }),
});

/**
 * "Look at top card" on the own deck / egg deck (human 2026-11-11, divergence #120): shown face
 * up at once (`pilePeek`); online the room is told, the others see it face down (#125, ADR-085).
 * Toggles to "Stop looking" while the pile's top card is shown. No log line.
 */
const peekEntry = (pile: PeekPile, count: number, started: boolean): GlassMenuAction => {
  const open = usePilePeek.getState()[pile] !== null;
  return {
    id: 'peek-top',
    label: open ? 'Stop looking' : 'Look at top card',
    icon: icon(open ? faEyeSlash : faEye),
    disabled: !open && (!started || count === 0),
    onSelect: () => pilePeek.toggle(pile),
  };
};

/** Legacy "Activate Effect": effect highlight (2.6 s, cleared by the relay) + log line. */
export const activateEffect = (send: Send, seat: Seat, uid: string) => {
  send({ type: 'addHighlight', seat, cardId: uid, kind: 'effect' });
};

/**
 * Human 2026-11-03: a card menu's move destinations sit one level down, under one "Move to…" row
 * in the place of the first destination (same entries, order and separators inside).
 */
export const moveToMenu = (
  destinations: readonly GlassMenuAction[],
  separatorBefore?: boolean,
): GlassMenuEntry => ({
  id: 'move-to',
  label: 'Move to…',
  icon: icon(faArrowsUpDownLeftRight),
  separatorBefore,
  children: destinations,
});

/** One move destination of the card menus' "Move to…" submenu and the choose-mode bar. */
export type MoveDestinationId =
  | 'to-hand'
  | 'to-battle'
  | 'to-deck-top'
  | 'to-deck-bottom'
  | 'to-egg-top'
  | 'to-egg-bottom'
  | 'sec-top'
  | 'sec-bottom'
  | 'to-trash';

interface MoveDestination {
  id: MoveDestinationId;
  /** Full name: the menu row and the bar button's accessible name. */
  label: string;
  /** The choose-mode bar's target word before the icon (human 2026-10-29). */
  short: string;
  icon: Parameters<typeof FontAwesomeIcon>[0]['icon'];
  to: MoveTarget;
  /** Security is face down like every other security move; elsewhere the reducer decides. */
  faceUp?: false;
  separatorBefore?: boolean;
}

/**
 * The one destination list (human 2026-11-03) shared by the board card menus' "Move to…"
 * submenu (`moveEntries`, one card) and the card-list dialogs' choose-mode bar
 * (`batchMoveEntries`, several cards): same ids, labels, icons, order and face.
 */
const MOVE_DESTINATIONS: readonly MoveDestination[] = [
  {
    id: 'to-hand',
    label: 'To Hand',
    short: 'Hand',
    icon: faHandBackFist,
    to: pileTarget('hand', 'top'),
  },
  {
    id: 'to-battle',
    label: 'To Battle Area',
    short: 'BA',
    icon: faLayerGroup,
    to: { kind: 'newStack' },
  },
  {
    id: 'to-deck-top',
    label: 'To Deck Top',
    short: 'Deck',
    icon: faArrowUp,
    to: pileTarget('deck', 'top'),
    separatorBefore: true,
  },
  {
    id: 'to-deck-bottom',
    label: 'To Deck Bottom',
    short: 'Deck',
    icon: faArrowDown,
    to: pileTarget('deck', 'bottom'),
  },
  // Divergence #95 (human 2026-11-06): a Digi-Egg gets these in the place of Deck Top / Bottom.
  {
    id: 'to-egg-top',
    label: 'To Egg Deck Top',
    short: 'Egg',
    icon: faArrowUp,
    to: pileTarget('eggDeck', 'top'),
    separatorBefore: true,
  },
  {
    id: 'to-egg-bottom',
    label: 'To Egg Deck Bottom',
    short: 'Egg',
    icon: faArrowDown,
    to: pileTarget('eggDeck', 'bottom'),
  },
  {
    id: 'sec-top',
    label: 'To Security Top',
    short: 'SS',
    icon: faArrowUp,
    to: pileTarget('security', 'top'),
    faceUp: false,
    separatorBefore: true,
  },
  {
    id: 'sec-bottom',
    label: 'To Security Bottom',
    short: 'SS',
    icon: faArrowDown,
    to: pileTarget('security', 'bottom'),
    faceUp: false,
  },
  {
    id: 'to-trash',
    label: 'To Trash',
    short: 'Trash',
    icon: faTrashCan,
    to: pileTarget('trash', 'top'),
    separatorBefore: true,
  },
];

const destinations = (omit: readonly MoveDestinationId[]) =>
  MOVE_DESTINATIONS.filter((d) => !omit.includes(d.id));

/** Pile type guard (divergence #95): whether card `uid` may go to destination `d`. */
const fits = (d: MoveDestination, uid: string) =>
  d.to.kind !== 'pile' || fitsPile([uid], d.to.zone);

/** The choose-mode bar's tooltip on a pile none of the selected cards may go into. */
const unfitReason = (d: MoveDestination) =>
  d.to.kind === 'pile' && d.to.zone === 'eggDeck'
    ? 'Only Digi-Eggs can go into the egg deck'
    : 'Digi-Eggs cannot go into the deck';

/**
 * The "Move to…" destinations of one card (`moveCard`, or `detachLinked` for a linked card),
 * minus `omit` (the card's own place where moving there is a no-op) and minus the piles the card
 * may not go into (divergence #95: a Digi-Egg gets Egg Deck Top / Bottom instead of Deck Top /
 * Bottom, every other card only the deck pair; hidden like the other unavailable destinations).
 */
export function moveEntries(
  send: Send,
  seat: Seat,
  source: { uid: string; zone: string; linked?: boolean },
  omit: readonly MoveDestinationId[] = [],
): GlassMenuAction[] {
  return destinations(omit)
    .filter((d) => fits(d, source.uid))
    .map((d) => ({
      id: d.id,
      label: d.label,
      icon: icon(d.icon),
      separatorBefore: d.separatorBefore,
      onSelect: () => send(cardMove({ kind: 'card', ...source }, seat, d.to, d.faceUp)),
    }));
}

/**
 * Legacy "Target Card": a 3.5 s target highlight (red glow on the card's stack or trash pile).
 * In the card-list dialogs (human 2026-10-29, divergence #77) and, since human 2026-11-05
 * (divergence #92), on every own hand / field / linked / reveal / visible security card and every card
 * of the other seat. `seat` is the acting seat; `uid` may be an opponent card (targeting never
 * reveals it).
 */
export const targetCard = (send: Send, seat: Seat, uid: string) =>
  send({ type: 'addHighlight', seat, cardId: uid, kind: 'target' });

/** The board menus' "Target Card" row (same entry as the card-list dialogs'). */
export const targetEntry = (send: Send, seat: Seat, uid: string): GlassMenuAction => ({
  id: 'target',
  label: 'Target Card',
  icon: icon(faCrosshairs),
  onSelect: () => targetCard(send, seat, uid),
});

/**
 * The card menu inside the card-list dialogs (human 2026-10-29, divergence #77): Activate Effect
 * and Target Card, plus Flip Card in the stack dialog. Moves are in choose mode.
 */
export function dialogCardEntries(
  send: Send,
  seat: Seat,
  uid: string,
  options: { flip?: boolean } = {},
): GlassMenuAction[] {
  const out: GlassMenuAction[] = [
    {
      id: 'effect',
      label: 'Activate Effect',
      icon: icon(faFire),
      onSelect: () => activateEffect(send, seat, uid),
    },
    targetEntry(send, seat, uid),
  ];
  if (options.flip)
    out.push({
      id: 'flip',
      label: 'Flip Card',
      icon: icon(faEye),
      separatorBefore: true,
      onSelect: () => send({ type: 'flip', seat, uid }),
    });
  return out;
}

/**
 * A choose-mode bar action (ADR-052): a menu entry plus the short target word the bar shows
 * before the icon (human 2026-10-29); `label` stays the full accessible name.
 */
export interface BatchEntry extends GlassMenuAction {
  label: string;
  short: string;
  /** Why the entry is disabled for the current selection (the button's tooltip). */
  reason?: string;
}

/**
 * Choose mode of the card-list dialogs (ADR-052): the same destinations as `moveEntries` for
 * several cards (`selected` in selection order), each one `moveCards`, minus `omit`. The bar has
 * both the deck and the egg deck pair; a pile move takes only the selected cards that may go there
 * and skips the others silently (divergence #95, human 2026-11-06: eggs never into the deck, only
 * eggs into the egg deck). A pile none of them may go into is disabled, its reason the tooltip.
 */
export function batchMoveEntries(
  send: Send,
  seat: Seat,
  selected: readonly string[],
  omit: readonly MoveDestinationId[] = [],
): BatchEntry[] {
  return destinations(omit).map((d) => {
    const valid = selected.filter((uid) => fits(d, uid));
    const none = selected.length > 0 && valid.length === 0;
    return {
      id: d.id,
      label: d.label,
      short: d.short,
      icon: icon(d.icon),
      ...(none ? { disabled: true, reason: unfitReason(d) } : {}),
      onSelect: () => valid.length > 0 && send(cardsMove(valid, seat, d.to, d.faceUp)),
    };
  });
}

/** Menu entries per target (legacy ContextMenus.tsx), built from the current store state. */
export function menuEntries(target: MenuTarget, send: Send, log: Log): GlassMenuEntry[] {
  const s = useGameStore.getState();
  const seat = s.seat;
  const p = s.game.players[seat];
  const started = s.bootStage === 3;
  const card = target.uid
    ? [
        ...p.hand,
        ...p.trash,
        ...p.reveal,
        ...p.battleArea.flatMap((x) => [...x.cards, ...x.linked]),
        ...(p.breedingArea ? [...p.breedingArea.cards, ...p.breedingArea.linked] : []),
      ].find((c) => c.uid === target.uid)
    : undefined;
  const catalog = card && s.ctx ? resolveGameCard(s.ctx, card.cardId) : undefined;

  switch (target.kind) {
    case 'opp':
      // Any opponent card, also face down (hand, security): targeting reveals nothing.
      return target.uid ? [targetEntry(send, seat, target.uid)] : [];

    case 'oppTrash':
      return [
        {
          id: 'open',
          label: 'Open Trash',
          icon: icon(faMagnifyingGlass),
          onSelect: () => boardUi.set({ oppTrashOpen: true }),
        },
      ];

    case 'battle':
      // Replaces the legacy TokenButton (human 2026-10-24): opens the board-scoped token picker.
      return [
        {
          id: 'place-token',
          label: 'Place Token',
          icon: icon(faCircleDot),
          disabled: s.bootStage !== 3,
          onSelect: () => boardUi.set({ tokenOpen: true }),
        },
        {
          // Human 2026-10-30 (divergence #78): DP / security attack / markers for every eligible
          // top card at once; disabled while there is none.
          id: 'battle-mods',
          label: 'Set Modifiers…',
          icon: icon(faSliders),
          separatorBefore: true,
          disabled:
            !s.ctx ||
            battleAreaModifierTargets(p, (id) => resolveGameCard(s.ctx!, id)).length === 0,
          onSelect: () => boardUi.set({ battleModifiersOpen: true }),
        },
        {
          // Human 2026-10-30: the single-card clear on every eligible top card; no confirmation
          // (the single-card clear has none), disabled while none of them has a modifier.
          id: 'battle-clear-mods',
          label: 'Clear Modifiers',
          icon: icon(faEraser),
          disabled:
            !s.ctx || battleAreaClearTargets(p, (id) => resolveGameCard(s.ctx!, id)).length === 0,
          onSelect: () => send({ type: 'clearBattleAreaModifiers', seat }),
        },
      ];
    case 'eggDeck':
      return [peekEntry('eggDeck', p.eggDeck.length, started)];

    case 'deck':
      return [
        peekEntry('deck', p.deck.length, started),
        {
          id: 'reveal-top',
          label: 'Reveal Top Deck Card',
          icon: icon(faEye),
          separatorBefore: true,
          disabled: !started || p.deck.length === 0,
          onSelect: () => send({ type: 'revealFromDeck', seat, position: 'top' }),
        },
        {
          id: 'reveal-bottom',
          label: 'Reveal Bottom Deck Card ↺',
          icon: icon(faEye),
          disabled: !started || p.deck.length === 0,
          onSelect: () => send({ type: 'revealFromDeck', seat, position: 'bottom' }),
        },
        {
          id: 'top-trash',
          label: 'Top Card to Trash',
          icon: icon(faTrashCan),
          disabled: !started || p.deck.length === 0,
          onSelect: () => send({ type: 'deckTopToTrash', seat }),
        },
        {
          id: 'top-security',
          label: 'Top Card to Security (face down)',
          icon: icon(faShield),
          disabled: !started || p.deck.length === 0,
          onSelect: () => send({ type: 'deckTopToSecurity', seat }),
        },
        {
          id: 'shuffle',
          label: 'Shuffle Deck',
          icon: icon(faShuffle),
          separatorBefore: true,
          disabled: p.deck.length < 2,
          onSelect: () => send({ type: 'shuffle', seat, zone: 'deck' }),
        },
      ];

    case 'security': {
      // Revision 3: only pile-level actions; single cards use their own menu / drag.
      const peek = useBoardUi.getState().securityPeek;
      return [
        {
          id: 'shuffle',
          label: 'Shuffle',
          icon: icon(faShuffle),
          disabled: p.security.length < 2,
          onSelect: () => send({ type: 'shuffle', seat, zone: 'security' }),
        },
        {
          id: 'peek',
          label: peek ? 'Stop looking' : 'Look at stack',
          icon: icon(peek ? faEyeSlash : faEye),
          disabled: p.security.length === 0 && !peek,
          onSelect: () => {
            // Local only: this client shows its security face up. TODO(multiplayer): notify opponent
            boardUi.set({ securityPeek: !peek });
            log({ kind: 'securityPeek', open: !peek });
          },
        },
        { ...showZoneEntry('security'), disabled: p.security.length === 0 },
      ];
    }

    case 'securityCard': {
      const c = target.uid ? p.security.find((x) => x.uid === target.uid) : undefined;
      if (!c) return [];
      // Target Card on a security card the owner can see (face up, or "Look at stack").
      const visible = c.faceUp || useBoardUi.getState().securityPeek;
      return [
        {
          id: 'reveal',
          label: 'Reveal',
          icon: icon(faEye),
          onSelect: () =>
            send({ type: 'moveCard', seat, uid: c.uid, to: pileTarget('reveal', 'top') }),
        },
        ...(visible ? [targetEntry(send, seat, c.uid)] : []),
        // Security Top / Bottom stay: for a security card they are reorder moves.
        moveToMenu(moveEntries(send, seat, { uid: c.uid, zone: 'security' })),
        {
          id: 'flip',
          label: 'Flip Card',
          icon: icon(faEye),
          separatorBefore: true,
          onSelect: () => send({ type: 'flip', seat, uid: c.uid }),
        },
        showZoneEntry('security'),
      ];
    }

    case 'trash':
      return [
        {
          id: 'open',
          label: 'Open Trash',
          icon: icon(faMagnifyingGlass),
          onSelect: () => boardUi.set({ trashOpen: true }),
        },
      ];

    case 'hand': {
      if (!card) return [];
      return [
        {
          id: 'effect',
          label: 'Activate Effect',
          icon: icon(faFire),
          onSelect: () => activateEffect(send, seat, card.uid),
        },
        targetEntry(send, seat, card.uid),
        {
          id: 'flip',
          label: card.faceUp ? 'Stop Showing Card' : 'Show Card',
          icon: icon(card.faceUp ? faEyeSlash : faEye),
          separatorBefore: true,
          onSelect: () => send({ type: 'flip', seat, uid: card.uid }),
        },
        showZoneEntry('hand'),
        moveToMenu(moveEntries(send, seat, { uid: card.uid, zone: 'hand' }, ['to-hand']), true),
      ];
    }

    case 'reveal':
      if (!card) return [];
      return [
        {
          id: 'effect',
          label: 'Activate Effect',
          icon: icon(faFire),
          onSelect: () => activateEffect(send, seat, card.uid),
        },
        targetEntry(send, seat, card.uid),
        moveToMenu(moveEntries(send, seat, { uid: card.uid, zone: 'reveal' }), true),
      ];

    case 'linked':
      if (!card) return [];
      return [
        {
          id: 'effect',
          label: 'Activate Effect',
          icon: icon(faFire),
          onSelect: () => activateEffect(send, seat, card.uid),
        },
        targetEntry(send, seat, card.uid),
        {
          id: 'flip',
          label: 'Flip Card',
          icon: icon(faEye),
          separatorBefore: true,
          onSelect: () => send({ type: 'flip', seat, uid: card.uid }),
        },
        moveToMenu(
          moveEntries(send, seat, { uid: card.uid, zone: 'battleArea', linked: true }),
          true,
        ),
      ];

    case 'field': {
      if (!card || !target.stackId) return [];
      const stackId = target.stackId;
      const isTamer = catalog?.cardType.includes('Tamer') ?? false;
      // Legacy `hasModifierMenu`: Digimon / Digimon-Option types and the tamers with DP.
      const modifiable = catalog ? hasModifierMenu(catalog) : false;
      const stunned = card.modifiers.keywords.includes('SICK');
      const inBreeding = p.breedingArea?.id === stackId;
      const entries: GlassMenuEntry[] = [
        {
          id: 'effect',
          label: 'Activate Effect',
          icon: icon(faFire),
          onSelect: () => activateEffect(send, seat, card.uid),
        },
        targetEntry(send, seat, card.uid),
      ];
      // Attack / effect arrows (human 2026-10-27): only from the top card of an own battle stack.
      // "Attack…" only during the own turn (human 2026-11-07, divergence #100).
      const battleStack = p.battleArea.find((x) => x.id === stackId);
      const top = battleStack?.cards.at(-1)?.uid === card.uid;
      const lone = battleStack?.cards.length === 1;
      if (top) {
        const ownTurn = s.turn === seat;
        entries.push(
          ...(ownTurn
            ? [
                {
                  id: 'attack',
                  label: 'Attack…',
                  icon: icon(faBurst),
                  separatorBefore: true,
                  onSelect: () => targetingStore.start('attack', card.uid),
                },
              ]
            : []),
          {
            id: 'effect-on',
            label: 'Use effect on…',
            icon: icon(faWandMagicSparkles),
            separatorBefore: !ownTurn,
            onSelect: () => targetingStore.start('effect', card.uid),
          },
        );
      }
      if (isTamer)
        entries.push({
          id: 'stun',
          label: stunned ? 'Unmark Stun' : 'Mark as Stun',
          icon: icon(faBolt),
          separatorBefore: true,
          onSelect: () =>
            send({
              type: 'setModifiers',
              seat,
              uid: card.uid,
              modifiers: {
                ...card.modifiers,
                keywords: stunned
                  ? card.modifiers.keywords.filter((k) => k !== 'SICK')
                  : [...card.modifiers.keywords, 'SICK'],
              },
            }),
        });
      if (modifiable)
        entries.push(
          {
            id: 'clear-mods',
            label: 'Clear Modifiers',
            icon: icon(faEraser),
            separatorBefore: true,
            onSelect: () => send({ type: 'clearModifiers', seat, uid: card.uid }),
          },
          {
            id: 'set-mods',
            label: 'Set Modifiers…',
            icon: icon(faSliders),
            onSelect: () => boardUi.set({ modifierUid: card.uid }),
          },
        );
      if (!inBreeding)
        entries.push({
          id: 'training',
          label: 'Training',
          icon: icon(faDumbbell),
          separatorBefore: true,
          disabled: p.deck.length === 0,
          onSelect: () => send({ type: 'training', seat, stackId }),
        });
      entries.push(
        {
          id: 'flip',
          label: 'Flip Card',
          icon: icon(faEye),
          separatorBefore: true,
          onSelect: () => send({ type: 'flip', seat, uid: card.uid }),
        },
        {
          id: 'stack',
          label: 'Show Stack',
          icon: icon(faMagnifyingGlass),
          separatorBefore: true,
          onSelect: () => boardUi.set({ stackDialog: stackId }),
        },
        moveToMenu(
          moveEntries(
            send,
            seat,
            { uid: card.uid, zone: inBreeding ? 'breedingArea' : 'battleArea' },
            // The lone card of a battle-area stack is already its own stack there.
            lone ? ['to-battle'] : [],
          ),
          true,
        ),
      );
      return entries;
    }
  }
}
