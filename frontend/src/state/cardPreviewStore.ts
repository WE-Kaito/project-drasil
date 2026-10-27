/**
 * The floating card preview next to the pointer (log card references, divergence #67), outside
 * React like `hoverStore`: only the one `CardPreview` element subscribes (image source); the
 * position is written straight onto that element on every pointer move, so moving the pointer
 * renders nothing and the board never commits.
 */
export interface CardPreviewState {
  src: string | null;
  alt: string;
}

/** Preview box (7:10) and its distance from the pointer, px. */
export const PREVIEW_W = 150;
export const PREVIEW_H = 210;
const OFFSET = 18;

let state: CardPreviewState = { src: null, alt: '' };
let element: HTMLElement | null = null;
const listeners = new Set<() => void>();

function update(next: CardPreviewState) {
  state = next;
  for (const listener of listeners) listener();
}

/** Right and below the pointer; flipped to the other side where the viewport ends. */
function place(x: number, y: number) {
  if (!element) return;
  const left = x + OFFSET + PREVIEW_W <= window.innerWidth ? x + OFFSET : x - OFFSET - PREVIEW_W;
  const top = Math.max(4, Math.min(y + OFFSET, window.innerHeight - PREVIEW_H - 4));
  element.style.transform = `translate(${Math.round(Math.max(4, left))}px, ${Math.round(top)}px)`;
}

export const cardPreview = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
  getSnapshot: (): CardPreviewState => state,
  /** The preview element (ref callback of `CardPreview`). */
  attach(node: HTMLElement | null) {
    element = node;
  },
  show(src: string, alt: string, x: number, y: number) {
    place(x, y);
    if (state.src !== src || state.alt !== alt) update({ src, alt });
  },
  move(x: number, y: number) {
    if (state.src) place(x, y);
  },
  hide() {
    if (state.src !== null) update({ src: null, alt: '' });
  },
};
