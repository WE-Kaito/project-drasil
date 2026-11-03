import {
  battleAreaClearTargets,
  battleAreaModifierTargets,
  hasModifierMenu,
  resolveGameCard,
  type LogEvent,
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
import { cardMove, cardsMove, pileTarget } from '../dnd/dropModel';
import { targetingStore } from '../targeting/targeting';

export type MenuKind =
  | 'hand'
  | 'field'
  | 'linked'
  | 'deck'
  | 'security'
  | 'securityCard'
  | 'trash'
  | 'reveal'
  /** Empty space of the own battle area (stacks keep their `field` menu). */
  | 'battle';

export interface MenuTarget {
  kind: MenuKind;
  uid?: string;
  stackId?: string;
}

type Send = (action: ClientAction) => void;
type Log = (event: LogEvent) => void;

const icon = (i: Parameters<typeof FontAwesomeIcon>[0]['icon']) => <FontAwesomeIcon icon={i} />;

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

export function moveEntries(
  send: Send,
  seat: Seat,
  source: { uid: string; zone: string; linked?: boolean },
  options: { hand?: boolean; battle?: boolean } = {},
): GlassMenuAction[] {
  const go = (to: Parameters<typeof cardMove>[2], faceUp?: boolean) =>
    send(cardMove({ kind: 'card', ...source }, seat, to, faceUp));
  const out: GlassMenuAction[] = [];
  if (options.hand !== false)
    out.push({
      id: 'to-hand',
      label: 'To Hand',
      icon: icon(faHandBackFist),
      onSelect: () => go(pileTarget('hand', 'top')),
      separatorBefore: true,
    });
  if (options.battle)
    out.push({
      id: 'to-battle',
      label: 'To Battle Area',
      icon: icon(faLayerGroup),
      onSelect: () => go({ kind: 'newStack' }),
    });
  out.push(
    {
      id: 'to-deck-top',
      label: 'To Deck Top',
      icon: icon(faArrowUp),
      onSelect: () => go(pileTarget('deck', 'top')),
      separatorBefore: options.hand === false,
    },
    {
      id: 'to-deck-bottom',
      label: 'To Deck Bottom',
      icon: icon(faArrowDown),
      onSelect: () => go(pileTarget('deck', 'bottom')),
    },
    {
      id: 'to-trash',
      label: 'To Trash',
      icon: icon(faTrashCan),
      onSelect: () => go(pileTarget('trash', 'top')),
    },
  );
  return out;
}

/**
 * Legacy "Target Card": a 3.5 s target highlight (red glow on the card's stack or trash pile).
 * Only in the card-list dialogs (human 2026-10-29, divergence #77); the board menus keep it removed.
 */
export const targetCard = (send: Send, seat: Seat, uid: string) =>
  send({ type: 'addHighlight', seat, cardId: uid, kind: 'target' });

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
    {
      id: 'target',
      label: 'Target Card',
      icon: icon(faCrosshairs),
      onSelect: () => targetCard(send, seat, uid),
    },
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
}

/**
 * Choose mode of the card-list dialogs (ADR-052): the move entries of `moveEntries` for several
 * cards (`selected` in selection order), each one `moveCards`. Same ids, labels and icons.
 */
export function batchMoveEntries(
  send: Send,
  seat: Seat,
  selected: readonly string[],
  options: { battle?: boolean; trash?: boolean } = {},
): BatchEntry[] {
  const go = (to: Parameters<typeof cardsMove>[2]) => send(cardsMove(selected, seat, to));
  const out: BatchEntry[] = [
    {
      id: 'to-hand',
      label: 'To Hand',
      short: 'Hand',
      icon: icon(faHandBackFist),
      onSelect: () => go(pileTarget('hand', 'top')),
    },
  ];
  if (options.battle)
    out.push({
      id: 'to-battle',
      label: 'To Battle Area',
      short: 'BA',
      icon: icon(faLayerGroup),
      onSelect: () => go({ kind: 'newStack' }),
    });
  out.push(
    {
      id: 'to-deck-top',
      label: 'To Deck Top',
      short: 'Deck',
      icon: icon(faArrowUp),
      onSelect: () => go(pileTarget('deck', 'top')),
    },
    {
      id: 'to-deck-bottom',
      label: 'To Deck Bottom',
      short: 'Deck',
      icon: icon(faArrowDown),
      onSelect: () => go(pileTarget('deck', 'bottom')),
    },
  );
  // Human 2026-10-29: security top / bottom, face down like every other security move.
  out.push(
    {
      id: 'sec-top',
      label: 'To Security Top',
      short: 'SS',
      icon: icon(faArrowUp),
      onSelect: () => send(cardsMove(selected, seat, pileTarget('security', 'top'), false)),
    },
    {
      id: 'sec-bottom',
      label: 'To Security Bottom',
      short: 'SS',
      icon: icon(faArrowDown),
      onSelect: () => send(cardsMove(selected, seat, pileTarget('security', 'bottom'), false)),
    },
  );
  if (options.trash !== false)
    out.push({
      id: 'to-trash',
      label: 'To Trash',
      short: 'Trash',
      icon: icon(faTrashCan),
      onSelect: () => go(pileTarget('trash', 'top')),
    });
  return out;
}

/** Choose mode: "Flip Card" for several cards, one `flipCards`. */
export const batchFlipEntry = (
  send: Send,
  seat: Seat,
  selected: readonly string[],
): BatchEntry => ({
  id: 'flip',
  label: 'Flip Card',
  short: 'Flip',
  icon: icon(faEye),
  onSelect: () => send({ type: 'flipCards', seat, uids: [...selected] }),
});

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
    case 'deck':
      return [
        {
          id: 'reveal-top',
          label: 'Reveal Top Deck Card',
          icon: icon(faEye),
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
      ];
    }

    case 'securityCard': {
      const c = target.uid ? p.security.find((x) => x.uid === target.uid) : undefined;
      if (!c) return [];
      const go = (
        to: Parameters<typeof pileTarget>[0],
        position: 'top' | 'bottom',
        faceUp?: boolean,
      ) =>
        send({
          type: 'moveCard',
          seat,
          uid: c.uid,
          to: pileTarget(to, position),
          ...(faceUp === undefined ? {} : { faceUp }),
        });
      return [
        { id: 'reveal', label: 'Reveal', icon: icon(faEye), onSelect: () => go('reveal', 'top') },
        moveToMenu([
          {
            id: 'to-hand',
            label: 'To Hand',
            icon: icon(faHandBackFist),
            onSelect: () => go('hand', 'top'),
          },
          {
            id: 'to-battle',
            label: 'To Battle Area',
            icon: icon(faLayerGroup),
            onSelect: () => send({ type: 'moveCard', seat, uid: c.uid, to: { kind: 'newStack' } }),
          },
          {
            id: 'to-trash',
            label: 'To Trash',
            icon: icon(faTrashCan),
            onSelect: () => go('trash', 'top'),
          },
          {
            id: 'sec-top',
            label: 'To Security Top',
            icon: icon(faArrowUp),
            separatorBefore: true,
            onSelect: () => go('security', 'top', false),
          },
          {
            id: 'sec-bottom',
            label: 'To Security Bottom',
            icon: icon(faArrowDown),
            onSelect: () => go('security', 'bottom', false),
          },
          {
            id: 'to-deck-top',
            label: 'To Deck Top',
            icon: icon(faArrowUp),
            separatorBefore: true,
            onSelect: () => go('deck', 'top'),
          },
          {
            id: 'to-deck-bottom',
            label: 'To Deck Bottom',
            icon: icon(faArrowDown),
            onSelect: () => go('deck', 'bottom'),
          },
        ]),
        {
          id: 'flip',
          label: 'Flip Card',
          icon: icon(faEye),
          separatorBefore: true,
          onSelect: () => send({ type: 'flip', seat, uid: c.uid }),
        },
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
        {
          id: 'flip',
          label: card.faceUp ? 'Stop Showing Card' : 'Show Card',
          icon: icon(card.faceUp ? faEyeSlash : faEye),
          separatorBefore: true,
          onSelect: () => send({ type: 'flip', seat, uid: card.uid }),
        },
        moveToMenu(
          [
            ...moveEntries(send, seat, { uid: card.uid, zone: 'hand' }, { hand: false }),
            {
              id: 'to-security',
              label: 'To Security Top (face down)',
              icon: icon(faShield),
              onSelect: () =>
                send({
                  type: 'moveCard',
                  seat,
                  uid: card.uid,
                  to: pileTarget('security', 'top'),
                  faceUp: false,
                }),
            },
          ],
          true,
        ),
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
        moveToMenu(
          moveEntries(send, seat, { uid: card.uid, zone: 'reveal' }, { battle: true }),
          true,
        ),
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
      ];
      // Attack / effect arrows (human 2026-10-27): only from the top card of an own battle stack.
      const top = p.battleArea.find((x) => x.id === stackId)?.cards.at(-1)?.uid === card.uid;
      if (top)
        entries.push(
          {
            id: 'attack',
            label: 'Attack…',
            icon: icon(faBurst),
            separatorBefore: true,
            onSelect: () => targetingStore.start('attack', card.uid),
          },
          {
            id: 'effect-on',
            label: 'Use effect on…',
            icon: icon(faWandMagicSparkles),
            onSelect: () => targetingStore.start('effect', card.uid),
          },
        );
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
          moveEntries(send, seat, {
            uid: card.uid,
            zone: inBreeding ? 'breedingArea' : 'battleArea',
          }),
          true,
        ),
      );
      return entries;
    }
  }
}
