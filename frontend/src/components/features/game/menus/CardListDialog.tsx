import type { CardInstance } from '@drasil/shared';
import { useId, useState } from 'react';
import { useContextMenu } from '../../../../hooks/useContextMenu';
import { showCardBackOnError } from '../../../../data/sleeves';
import { cardSelectionStore } from '../../../../state/cardSelectionStore';
import { GameCard } from '../../../atoms/GameCard';
import { GlassButton } from '../../../atoms/GlassButton';
import { GlassDialog } from '../../../atoms/GlassDialog';
import { useBoardDialogHost } from '../boardDialogHost';
import { GlassMenu, type GlassMenuEntry } from '../../../atoms/GlassMenu';
import type { BatchEntry } from './menuEntries';
import { useCardFace } from '../cardFace';

export interface CardListDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  cards: readonly CardInstance[];
  /** Show every card face up (owner's view of trash / security / stack). */
  faceUp?: boolean;
  entriesFor: (card: CardInstance) => GlassMenuEntry[];
  /**
   * Choose mode (ADR-052): the actions for several cards, `selected` in selection order. Without
   * it the dialog has no choose mode.
   */
  batchEntries?: (selected: readonly string[]) => BatchEntry[];
  testId?: string;
  /** `false`: no per-card menu at all (a spectator's read-only view). */
  menus?: boolean;
}

/**
 * Modal list of a zone's cards (legacy CardDialog / StackDialog / opened security). Like on the
 * board, a click / tap on a visible card selects it for the details view (details column, or the
 * board's details dialog) and right-click / long press opens its menu inside the dialog (the menu
 * portals into the `<dialog>` top layer), through the shared `useContextMenu`.
 *
 * Choose mode (human 2026-10-29, ADR-052, divergence #77), like a phone gallery: "Move cards…" in
 * the header turns taps into selection toggles (Select All / None beside "Cancel"). Selected cards
 * carry their selection number; the footer bar offers the batch moves (target word before
 * the icon), which apply to all selected cards at once and then close the dialog. Escape and
 * "Cancel" leave choose mode first; the selection is UI state of this dialog only.
 */
export function CardListDialog({
  open,
  onClose,
  title,
  cards,
  faceUp = true,
  entriesFor,
  batchEntries,
  testId,
  menus = true,
}: CardListDialogProps) {
  const face = useCardFace();
  const titleId = useId();
  const host = useBoardDialogHost();
  const [choosing, setChoosing] = useState(false);
  /**
   * Right-click / long press (no menu in choose mode). Resolves the card button; the card also
   * becomes the hovered card so the details column shows it while its menu is open.
   */
  const {
    menu,
    close: closeMenu,
    handlers,
  } = useContextMenu(
    (el) => {
      const button = el.closest<HTMLElement>('[data-list-uid]');
      const card = button && cards.find((c) => c.uid === button.dataset.listUid);
      if (!button || !card) return null;
      cardSelectionStore.setHovered(card.cardId);
      return { card, root: button.closest('dialog') };
    },
    () => choosing || !menus,
  );
  /** Selected uids in selection order (may hold cards that left the zone; filtered below). */
  const [picked, setPicked] = useState<string[]>([]);
  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (!open) {
      setChoosing(false);
      setPicked([]);
      closeMenu();
    }
  }

  const present = new Set(cards.map((c) => c.uid));
  const selected = picked.filter((uid) => present.has(uid));
  const canChoose = batchEntries !== undefined && cards.length > 0;
  const allPicked = selected.length === cards.length;

  const leave = () => {
    setChoosing(false);
    setPicked([]);
  };
  const close = () => {
    closeMenu();
    leave();
    onClose();
  };
  const enter = () => {
    closeMenu();
    setChoosing(true);
    setPicked([]);
  };
  const toggle = (uid: string) =>
    setPicked(selected.includes(uid) ? selected.filter((x) => x !== uid) : [...selected, uid]);

  /** A plain click / tap: a selection toggle in choose mode, else the details view (board click). */
  const onPick = (card: CardInstance, shown: boolean) => {
    if (choosing) toggle(card.uid);
    else if (shown) cardSelectionStore.setSelected(card.cardId, card.uid);
  };

  const entries = choosing && batchEntries ? batchEntries(selected) : [];
  const footer = choosing ? (
    <div
      role="toolbar"
      aria-label="Actions for the selected cards"
      data-testid="choose-actions"
      className="flex flex-wrap items-center justify-center gap-1 max-sm:gap-0.5"
    >
      {entries.map((entry) => (
        <GlassButton
          key={entry.id}
          blur={false}
          size="sm"
          data-entry={entry.id}
          disabled={selected.length === 0 || entry.disabled}
          aria-label={entry.label}
          title={entry.reason ?? entry.label}
          data-reason={entry.reason}
          className="gap-1 px-2.5 max-sm:gap-0.5 max-sm:px-1.5"
          onClick={() => {
            entry.onSelect();
            close();
          }}
        >
          {/* Human 2026-10-29: the target word before the icon, on every viewport. */}
          <span aria-hidden>{entry.short}</span>
          {entry.icon}
        </GlassButton>
      ))}
    </div>
  ) : undefined;

  return (
    <GlassDialog
      container={host}
      open={open}
      onClose={close}
      onEscape={() => {
        if (!choosing) return false;
        leave();
        return true;
      }}
      labelledBy={titleId}
      size="lg"
      footer={footer}
      header={
        <div className="flex min-w-0 items-center gap-2 pl-2">
          <h2 id={titleId} className="truncate text-base font-semibold">
            {title}{' '}
            <span data-testid="card-list-count" className="text-white/60">
              {choosing ? `(${selected.length} selected)` : `(${cards.length})`}
            </span>
          </h2>
          {canChoose && (
            <GlassButton
              blur={false}
              size="sm"
              aria-pressed={choosing}
              onClick={() => (choosing ? leave() : enter())}
            >
              {choosing ? 'Cancel' : 'Move cards…'}
            </GlassButton>
          )}
          {choosing && (
            <GlassButton
              blur={false}
              size="sm"
              onClick={() =>
                setPicked(
                  allPicked
                    ? []
                    : [
                        ...selected,
                        ...cards.map((c) => c.uid).filter((u) => !selected.includes(u)),
                      ],
                )
              }
            >
              {allPicked ? 'Select None' : 'Select All'}
            </GlassButton>
          )}
        </div>
      }
    >
      <ul
        data-testid={testId}
        data-choosing={choosing}
        {...handlers}
        className="flex flex-wrap justify-center gap-2 py-1 [--card-h:112px] [--card-w:80px]"
      >
        {cards.map((card) => {
          const f = face(card);
          const shown = faceUp || card.faceUp;
          const order = selected.indexOf(card.uid) + 1;
          const isPicked = order > 0;
          return (
            <li key={card.uid}>
              <button
                type="button"
                data-list-uid={card.uid}
                aria-label={shown ? f.name : 'Face-down card'}
                aria-pressed={choosing ? isPicked : undefined}
                data-dim={choosing && !isPicked}
                className="group relative cursor-pointer rounded-[5px]"
                onClick={() => onPick(card, shown)}
              >
                <GameCard
                  uid={card.uid}
                  register={false}
                  src={f.src}
                  backSrc={f.back}
                  faceUp={shown}
                  selected={isPicked}
                  alt={shown ? f.name : 'Card back'}
                  onError={showCardBackOnError}
                  className="transition-opacity group-data-[dim=true]:opacity-55"
                />
                {choosing && (
                  <span
                    aria-hidden
                    data-testid="choose-badge"
                    data-picked={isPicked}
                    className="pointer-events-none absolute top-1 right-1 grid size-6 place-items-center rounded-full border-2 border-white/90 bg-black/45 text-xs leading-none font-bold text-black shadow-[0_0_3px_#000] data-[picked=true]:border-amber-300 data-[picked=true]:bg-amber-300"
                  >
                    {isPicked ? order : ''}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      {menu && (
        <GlassMenu
          open
          x={menu.x}
          y={menu.y}
          root={menu.target.root}
          label="Card actions"
          scope="board"
          drillDown={menu.touch}
          onClose={closeMenu}
          entries={entriesFor(menu.target.card)}
        />
      )}
    </GlassDialog>
  );
}
