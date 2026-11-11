import type { LogEvent } from '@drasil/shared';
import { useDndMonitor } from '@dnd-kit/core';
import { useEffect, useRef, type MouseEvent, type ReactNode } from 'react';
import { useContextMenu } from '../../../hooks/useContextMenu';
import { useCompact } from '../../../state/compact';
import { cardSelectionStore } from '../../../state/cardSelectionStore';
import { useGameStore } from '../../../state/gameStore';
import { hoverStore } from '../../../state/hoverStore';
import { GlassMenu } from '../../atoms/GlassMenu';
import { anyCard } from './cardFace';
import { pilePeek } from './pilePeek';
import { menuEntries, type MenuKind, type MenuTarget } from './menus/menuEntries';
import { useTargeting } from './targeting/targeting';
import { useGameRelay, useGameSession } from './useGameRelay';

/** Legacy double-click window; a single tap on a stack card waits this long before selecting. */
export const DOUBLE_TAP_MS = 250;

const MENU_LABEL: Record<MenuKind, string> = {
  hand: 'Hand card',
  field: 'Field card',
  linked: 'Linked card',
  deck: 'Deck',
  eggDeck: 'Egg deck',
  security: 'Security stack',
  securityCard: 'Security card',
  trash: 'Trash',
  reveal: 'Revealed card',
  battle: 'Battle area',
  opp: 'Opponent card',
  oppTrash: 'Opponent trash',
};

function resolveMenu(el: Element): MenuTarget | null {
  const host = el.closest<HTMLElement>('[data-menu]');
  if (!host) return null;
  const kind = host.dataset.menu as MenuKind;
  return {
    kind,
    uid: host.dataset.uid,
    stackId: host.closest<HTMLElement>('[data-stack-id]')?.dataset.stackId,
  };
}

/** Selectable for the details view: the owner sees hand cards; elsewhere only face-up cards. */
function select(host: HTMLElement) {
  if (host.dataset.visible !== 'true') return;
  cardSelectionStore.setSelected(host.dataset.cardId ?? null, host.dataset.uid ?? null);
}

/**
 * Delegated board interactions on one wrapper (no per-card handlers): click selects a card for
 * the details view, a double click / double tap on a stack toggles its suspension (legacy tilt),
 * right-click / long-press opens the zone's context menu. Hovered board cards feed the details
 * panel through a `hoverStore` → `cardSelectionStore` bridge outside React.
 */
export function BoardInteractions({ children }: { children: ReactNode }) {
  const { sendAction } = useGameRelay();
  // Submenus (Move to…) drill down on touch and on compact viewports.
  const compact = useCompact();
  // Attack / effect targeting: captures input on the document while it runs (no menus, drags).
  useTargeting(sendAction);
  // No context menu while a card drag runs (a held finger mid-drag is not a long press); a drag
  // start also drops a pending long press.
  // Spectators get no menus at all (read-only).
  const { menu, close, cancelPress, handlers } = useContextMenu(
    resolveMenu,
    () => hoverStore.getSnapshot().dragging || useGameSession.getState().spectator,
  );
  useDndMonitor({ onDragStart: cancelPress });
  const tap = useRef<{
    stackId: string;
    at: number;
    timer: ReturnType<typeof setTimeout>;
  } | null>(null);

  useEffect(() => {
    let last: string | null = null;
    const unsubscribe = hoverStore.subscribe(() => {
      const { hoveredId } = hoverStore.getSnapshot();
      if (hoveredId === last) return;
      last = hoveredId;
      // Either seat (human 2026-11-05): face-up cards always; a face-down card only for its owner
      // in the own hand (never an opponent hand / security / deck card, never for spectators),
      // or an own deck / egg deck top card this client looks at (`pilePeek`, divergence #120).
      const found = hoveredId ? anyCard(hoveredId) : null;
      const visible =
        found &&
        (found.card.faceUp ||
          (found.own && found.zone === 'hand' && !useGameSession.getState().spectator) ||
          (found.own && pilePeek.isPeeked(found.card.uid)));
      // With the uid: the details derive the stack top's sources / linked cards from it.
      if (visible) cardSelectionStore.setHovered(found.card.cardId, found.card.uid);
      else cardSelectionStore.setHovered(null);
    });
    return () => {
      unsubscribe();
      if (tap.current) clearTimeout(tap.current.timer);
      cardSelectionStore.setHovered(null);
      // The selection survives navigation (old global state), its board instance does not.
      const { selectedId } = cardSelectionStore.getSnapshot();
      cardSelectionStore.setSelected(selectedId);
    };
  }, []);

  const onClick = (event: MouseEvent<HTMLDivElement>) => {
    // `display: contents` wrapper: test DOM containment against the board children (portals excluded).
    if (!(event.target instanceof Element) || !event.currentTarget.contains(event.target)) return;
    const host = event.target.closest<HTMLElement>('[data-uid][data-menu]');
    if (!host) return;
    const kind = host.dataset.menu;
    // Security cards have no click action (human 2026-10-26): revealing is a menu entry only.
    const stackId = host.closest<HTMLElement>('[data-stack-id]')?.dataset.stackId;
    if (kind === 'field' && stackId && !useGameSession.getState().spectator) {
      const pending = tap.current;
      const now = performance.now();
      // The browser's click count (`detail`) covers mouse double clicks even when the main thread
      // was busy; the timestamp covers double taps.
      const repeat =
        event.detail === 2 ||
        (pending !== null && pending.stackId === stackId && now - pending.at < DOUBLE_TAP_MS);
      if (repeat) {
        if (pending) clearTimeout(pending.timer);
        tap.current = null;
        sendAction({ type: 'toggleSuspend', seat: useGameStore.getState().seat, stackId });
        return;
      }
      if (pending) clearTimeout(pending.timer);
      tap.current = {
        stackId,
        at: now,
        timer: setTimeout(() => {
          tap.current = null;
          select(host);
        }, DOUBLE_TAP_MS),
      };
      return;
    }
    select(host);
  };

  const appendLog = (event: LogEvent) => useGameStore.getState().appendLog(event);

  return (
    <div {...handlers} onClick={onClick} className="contents">
      {children}
      {menu && (
        <GlassMenu
          open
          x={menu.x}
          y={menu.y}
          label={MENU_LABEL[menu.target.kind]}
          scope="board"
          drillDown={menu.touch || compact}
          onClose={close}
          entries={menuEntries(menu.target, sendAction, appendLog)}
        />
      )}
    </div>
  );
}
