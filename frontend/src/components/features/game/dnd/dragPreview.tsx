/**
 * Drag preview and ghosts (human brief, after revision 5). At drag start the preview is built
 * from store snapshots (no store hooks in the overlay), at drag start and once more when a held
 * drag picks up its stack: the dragged card, or for a stack drag the whole slice `cards[0..sliceIndex]` (+ the linked cards when the whole stack moves), at the
 * exact on-board card size measured from the source image (`offsetWidth/Height`: layout size,
 * unaffected by a tilt). The dragged cards stay on the field as ghosts: `data-ghost` on their
 * wrappers and `data-dragging` on the source stack, set on the DOM through the card registry, so
 * no other card re-renders; both are removed on drop / cancel.
 */
import type { CSSProperties } from 'react';
import { showCardBackOnError } from '../../../../data/sleeves';
import { cardRegistry } from '../../../../state/cardRegistry';
import { findLocalStack } from '../../../../state/gameStore';
import { GameCard } from '../../../atoms/GameCard';
import { useBoardUi } from '../boardUiStore';
import { faceOf, localCard } from '../cardFace';
import type { DragSource } from './dropModel';

interface PreviewCard {
  uid: string;
  src: string;
  back: string;
  faceUp: boolean;
}

export interface DragPreviewData {
  /** On-board card size in px. */
  w: number;
  h: number;
  /** Bottom → top. One entry for a card drag. */
  cards: PreviewCard[];
  linked: PreviewCard[];
  stack: boolean;
}

function previewCard(uid: string): PreviewCard | null {
  const found = localCard(uid);
  if (!found) return null;
  const f = faceOf(found.card);
  const peek = found.zone === 'security' && useBoardUi.getState().securityPeek;
  return {
    uid,
    src: f.src,
    back: f.back,
    faceUp: found.card.faceUp || found.zone === 'hand' || peek,
  };
}

/** The board's standard card size for the current breakpoint (`--card-w` / `--card-h`). */
function boardCardSize(): { w: number; h: number } | null {
  const board = document.querySelector('.game-board');
  if (!board) return null;
  const cs = getComputedStyle(board);
  const w = parseFloat(cs.getPropertyValue('--card-w'));
  const h = parseFloat(cs.getPropertyValue('--card-h'));
  return w > 0 && h > 0 ? { w, h } : null;
}

function measure(uid: string, zone?: string): { w: number; h: number } {
  // The reveal carousel scales its cards to the cell; a drag from there shows the usual size.
  if (zone === 'reveal') {
    const size = boardCardSize();
    if (size) return size;
  }
  const img = cardRegistry.get(uid);
  if (img && img.offsetWidth > 0) return { w: img.offsetWidth, h: img.offsetHeight };
  return { w: 70, h: 98 };
}

/** The cards a drag moves, bottom → top, and the linked cards that go along. */
function draggedUids(source: DragSource): { cards: string[]; linked: string[]; stackId?: string } {
  if (source.kind === 'card') return { cards: [source.uid], linked: [], stackId: source.stackId };
  const stack = findLocalStack(source.stackId);
  if (!stack) return { cards: [source.topUid], linked: [] };
  const whole = source.sliceIndex === stack.cards.length - 1;
  return {
    cards: stack.cards.slice(0, source.sliceIndex + 1).map((c) => c.uid),
    linked: whole ? stack.linked.map((c) => c.uid) : [],
    stackId: stack.id,
  };
}

export function buildPreview(source: DragSource): DragPreviewData | null {
  const { cards, linked } = draggedUids(source);
  const top = cards.at(-1);
  if (!top) return null;
  const list = cards.flatMap((uid) => previewCard(uid) ?? []);
  if (list.length === 0) return null;
  return {
    ...measure(top, source.kind === 'card' ? source.zone : undefined),
    cards: list,
    linked: linked.flatMap((uid) => previewCard(uid) ?? []),
    stack: source.kind === 'stack',
  };
}

/** Marks the dragged cards as ghosts; returns the cleanup. */
export function markGhosts(source: DragSource): () => void {
  const { cards, linked, stackId } = draggedUids(source);
  const touched: HTMLElement[] = [];
  for (const uid of [...cards, ...linked]) {
    const wrapper = cardRegistry.get(uid)?.closest<HTMLElement>('[data-uid]');
    if (!wrapper) continue;
    wrapper.setAttribute('data-ghost', 'true');
    touched.push(wrapper);
  }
  const stackEl =
    source.kind === 'stack' && stackId
      ? document.querySelector<HTMLElement>(`[data-stack-id="${CSS.escape(stackId)}"]`)
      : null;
  stackEl?.setAttribute('data-dragging', 'true');
  return () => {
    for (const el of touched) el.removeAttribute('data-ghost');
    stackEl?.removeAttribute('data-dragging');
  };
}

function Clone({ card }: { card: PreviewCard }) {
  return (
    <GameCard
      uid={card.uid}
      register={false}
      src={card.src}
      backSrc={card.back}
      faceUp={card.faceUp}
      alt=""
      onError={showCardBackOnError}
    />
  );
}

/**
 * The single overlay content: a lightweight clone at the measured card size. A stack preview is
 * anchored so its top card covers the grabbed card (bottom-right of the wrapper) and uses the board's fan rules (`.board-stack`).
 */
export function DragPreview({ preview }: { preview: DragPreviewData }) {
  // The overlay renders outside `.game-board`: the card size comes from the measurement.
  const size = { '--card-w': `${preview.w}px`, '--card-h': `${preview.h}px` } as CSSProperties;
  if (!preview.stack) {
    return (
      <div
        data-testid="drag-preview"
        style={size}
        className="relative cursor-grab-custom drop-shadow-[0_8px_16px_rgba(0,0,0,0.6)]"
      >
        <Clone card={preview.cards[0]!} />
      </div>
    );
  }
  return (
    <div data-testid="drag-preview" style={size} className="relative size-full cursor-grab-custom">
      <div
        data-linked={preview.linked.length > 0}
        className="board-stack absolute top-[calc(100%-var(--card-h))] right-0 isolate flex flex-col-reverse items-start drop-shadow-[0_8px_16px_rgba(0,0,0,0.6)] data-[linked=true]:pr-[calc(var(--card-h)*0.55)]"
      >
        {preview.cards.map((c) => (
          <div key={c.uid} className="stack-card">
            <Clone card={c} />
          </div>
        ))}
        {preview.linked.length > 0 && (
          <div className="absolute bottom-[8%] left-[calc(var(--card-w)*0.45)] -z-10 flex flex-col-reverse">
            {preview.linked.map((c) => (
              <div key={c.uid} className="linked-slot relative h-(--card-w) w-(--card-h)">
                <div className="absolute top-1/2 left-1/2 -translate-1/2 -rotate-90">
                  <Clone card={c} />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
