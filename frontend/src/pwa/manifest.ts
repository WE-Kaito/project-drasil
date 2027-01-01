import type { ManifestOptions } from 'vite-plugin-pwa';

/** Dark app background (`bg-neutral-950` on the body, index.css; also index.html theme-color). */
export const APP_BACKGROUND = '#0a0a0a';

/**
 * Web app manifest (ADR-056), emitted as `manifest.webmanifest` by vite-plugin-pwa
 * (vite.config.ts). Plain data: read by the build and by `tests/e2e/pwa.spec.ts`. No orientation:
 * the game is used in portrait and landscape.
 */
export const webManifest = {
  name: 'Project Drasil',
  short_name: 'Drasil',
  description: 'Fan-made Digimon Card Game simulator',
  start_url: '/',
  scope: '/',
  display: 'standalone',
  theme_color: APP_BACKGROUND,
  background_color: APP_BACKGROUND,
  // Made from the logo picture (human 2027-01-01; `icon-512.png` is that picture), like the
  // apple-touch-icon of index.html. Maskable: the whole picture at 84 % on a blurred copy of
  // itself, so the motif stays inside the safe zone. Tabs use the hand-drawn 32 px tab icon
  // (`favicon-32.png`).
  icons: [
    { src: '/pwa/icon-192.png', sizes: '192x192', type: 'image/png' },
    { src: '/pwa/icon-512.png', sizes: '512x512', type: 'image/png' },
    { src: '/pwa/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
} satisfies Partial<ManifestOptions>;
