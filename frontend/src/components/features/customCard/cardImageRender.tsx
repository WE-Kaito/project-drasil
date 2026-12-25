import { CUSTOM_CARD_IMAGE_HEIGHT, CUSTOM_CARD_IMAGE_WIDTH, type Card } from '@drasil/shared';
import { domToWebp } from 'modern-screenshot';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { CustomCardPreview } from './CustomCardPreview';
import type { ArtView } from './customCardStore';
import { fitCard } from './useCardFit';

/*
 * The rendered card image of a save (ADR-091): the creator's own renderer (`CustomCardPreview`)
 * mounted once more off-screen at its 630 × 880 design size, with the art as the data URL the
 * server's check handed back (same-origin pixels: the canvas never taints), captured to WebP by
 * modern-screenshot (frames and fonts are same-origin and embedded). Quality steps down until the
 * file is at most `TARGET_MAX_BYTES`. Browsers without a WebP encoder (Safari) yield a PNG; the
 * server re-encodes either.
 */

/** Aim: ~60–150 KB per card. */
const TARGET_MAX_BYTES = 150 * 1024;
const QUALITIES = [0.85, 0.75, 0.62, 0.5] as const;

/**
 * The effect text faces (ADR-092). `document.fonts.ready` alone is not enough: a face the page has
 * not used yet (an italic in the Arts line, say) starts loading only when the off-screen card is
 * laid out, possibly after `ready` resolved; loading them by name waits for each.
 */
const EFFECT_FACES = [
  '400 16px Cousine',
  '700 16px Cousine',
  'italic 400 16px Cousine',
  'italic 700 16px Cousine',
];

const base64Bytes = (dataUrl: string) => {
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  return Math.floor((base64.length * 3) / 4);
};

/** Every image under `root` loaded (or failed: a broken frame layer must not hang the save). */
async function imagesLoaded(root: HTMLElement) {
  await Promise.all(
    [...root.querySelectorAll('img')].map((img) =>
      img.complete && img.naturalWidth > 0 ? undefined : img.decode().catch(() => undefined),
    ),
  );
}

/**
 * Renders `card` with `artSrc` (a data URL or '') and returns the image as a data URL
 * (`image/webp`, or `image/png` where the browser cannot encode WebP).
 */
export async function renderCardImage({
  card,
  art,
  artSrc,
  creator,
}: {
  card: Card;
  art: ArtView;
  artSrc: string;
  creator: string | null;
}): Promise<string> {
  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.dataset.testid = 'custom-card-snapshot';
  // Off-screen, at the design width (scale 1), never in the way of the page.
  host.style.cssText = `position:fixed;left:-10000px;top:0;width:${CUSTOM_CARD_IMAGE_WIDTH}px;pointer-events:none;`;
  document.body.append(host);
  const root = createRoot(host);
  try {
    flushSync(() =>
      root.render(<CustomCardPreview card={card} art={art} src={artSrc} creator={creator} />),
    );
    await Promise.all(EFFECT_FACES.map((face) => document.fonts.load(face)));
    await document.fonts.ready;
    await imagesLoaded(host);
    // One frame for layout effects (fit scale, name squeeze).
    await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
    const node = host.querySelector<HTMLElement>('[data-testid="custom-card"]');
    if (!node) throw new Error('card render missing');
    // Fitted again with every face loaded: the same step and shift as the preview shows.
    fitCard(node);
    let result = '';
    for (const quality of QUALITIES) {
      result = await domToWebp(node, {
        width: CUSTOM_CARD_IMAGE_WIDTH,
        height: CUSTOM_CARD_IMAGE_HEIGHT,
        scale: 1,
        quality,
        backgroundColor: '#101014',
      });
      // A PNG (no WebP encoder) does not shrink with the quality.
      if (!result.startsWith('data:image/webp') || base64Bytes(result) <= TARGET_MAX_BYTES) break;
    }
    return result;
  } finally {
    root.unmount();
    host.remove();
  }
}
