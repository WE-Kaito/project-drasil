import { hasModifierMenu, resolveGameCard, type Seat } from '@drasil/shared';
import {
  faArrowDown,
  faArrowUp,
  faBolt,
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
} from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import type { GlassMenuEntry } from '../../../atoms/GlassMenu';
import type { ClientAction } from '../../../../colyseus/relayTypes';
import { useGameStore } from '../../../../state/gameStore';
import { boardUi, useBoardUi } from '../boardUiStore';
import { cardMove, pileTarget } from '../dnd/dropModel';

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
type Log = (text: string) => void;

const icon = (i: Parameters<typeof FontAwesomeIcon>[0]['icon']) => <FontAwesomeIcon icon={i} />;

/** Legacy "Activate Effect": effect highlight (2.6 s, cleared by the relay) + log line. */
export const activateEffect = (send: Send, seat: Seat, uid: string) => {
  // TODO(sounds): playActivateEffectSfx
  send({ type: 'addHighlight', seat, cardId: uid, kind: 'effect' });
};

/**
 * Legacy "Target Card": target highlight (3.5 s). When an effect is active (a card was just
 * activated), an effect arrow from that card to the target is added too (indicator, 3.5 s).
 */
export const targetCard = (send: Send, seat: Seat, uid: string) => {
  const source = useGameStore.getState().highlights.findLast((h) => h.kind === 'effect')?.cardId;
  // TODO(sounds): playTargetCardSfx
  send({ type: 'addHighlight', seat, cardId: uid, kind: 'target' });
  if (source && source !== uid)
    send({ type: 'addIndicator', seat, fromCardId: source, toCardId: uid, kind: 'effect' });
};

export function moveEntries(
  send: Send,
  seat: Seat,
  source: { uid: string; zone: string; linked?: boolean },
  options: { hand?: boolean; battle?: boolean } = {},
): GlassMenuEntry[] {
  const go = (to: Parameters<typeof cardMove>[2], faceUp?: boolean) =>
    send(cardMove({ kind: 'card', ...source }, seat, to, faceUp));
  const out: GlassMenuEntry[] = [];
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
          // TODO(sounds): playShuffleDeckSfx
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
          // TODO(sounds): playShuffleDeckSfx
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
            log(`[FIELD_UPDATE]≔【${peek ? 'Closed Security' : 'Opened Security'}】`);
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
        ...moveEntries(send, seat, { uid: card.uid, zone: 'reveal' }, { battle: true }),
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
          id: 'target',
          label: 'Target Card',
          icon: icon(faCrosshairs),
          onSelect: () => targetCard(send, seat, card.uid),
        },
        {
          id: 'flip',
          label: 'Flip Card',
          icon: icon(faEye),
          separatorBefore: true,
          onSelect: () => send({ type: 'flip', seat, uid: card.uid }),
        },
        ...moveEntries(send, seat, { uid: card.uid, zone: 'battleArea', linked: true }),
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
        {
          id: 'target',
          label: 'Target Card',
          icon: icon(faCrosshairs),
          onSelect: () => targetCard(send, seat, card.uid),
        },
      ];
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
        ...moveEntries(send, seat, {
          uid: card.uid,
          zone: inBreeding ? 'breedingArea' : 'battleArea',
        }),
      );
      return entries;
    }
  }
}
