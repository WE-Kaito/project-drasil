import type { IconDefinition } from '@fortawesome/fontawesome-svg-core';
import { faChessBoard, faLayerGroup, faRocket } from '@fortawesome/free-solid-svg-icons';

export interface ManualSlide {
  title: string;
  caption: string;
  /** Screenshot URL (e.g. `/manual/board-1.webp` in `public/`); without it a placeholder box shows. */
  src?: string;
}

export interface ManualTab {
  id: string;
  label: string;
  icon: IconDefinition;
  slides: readonly ManualSlide[];
}

const placeholders = (topic: string, count: number): ManualSlide[] =>
  Array.from({ length: count }, (_, i) => ({
    title: `${topic} ${i + 1}`,
    caption: `Screenshot placeholder ${i + 1}: a short explanation of this ${topic.toLowerCase()} step follows here.`,
  }));

/**
 * The manual's content (human 2026-11-15): tabs → slides. Placeholders for now; real screenshots
 * are dropped in by giving a slide a `src`.
 */
export const MANUAL_TABS: readonly ManualTab[] = [
  { id: 'basics', label: 'Basics', icon: faRocket, slides: placeholders('Basics', 3) },
  {
    id: 'deckbuilding',
    label: 'Deckbuilding',
    icon: faLayerGroup,
    slides: placeholders('Deckbuilding', 4),
  },
  { id: 'board', label: 'Board', icon: faChessBoard, slides: placeholders('Board', 3) },
];
