import { fileURLToPath } from 'node:url';
import babel from '@rolldown/plugin-babel';
import tailwindcss from '@tailwindcss/vite';
import react, { reactCompilerPreset } from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { webManifest } from './src/pwa/manifest';

const THIRTY_DAYS = 60 * 60 * 24 * 30;

// Installable PWA, online-only (ADR-056): a small app-shell precache, CacheFirst for static
// media, /api and Colyseus traffic never cached, a waiting worker announced by the update toast
// (src/pwa/).
// Off in `vite dev` (devOptions), so dev and Playwright run without a service worker.
const pwa = VitePWA({
  registerType: 'prompt',
  injectRegister: false,
  // The icons are precached by the `pwa/*` glob below; this would list them twice.
  includeManifestIcons: false,
  manifest: webManifest,
  workbox: {
    // App shell only: the Vite build output, the self-hosted fonts and the PWA icons.
    globPatterns: ['**/*.{js,css,html}', 'fonts/*.{ttf,otf}', 'pwa/*.{png,svg}'],
    navigateFallback: '/index.html',
    // REST and the OAuth redirects (/api/auth/...) always reach the network, never the shell.
    navigateFallbackDenylist: [/^\/api\//, /^\/matchmake\//],
    cleanupOutdatedCaches: true,
    runtimeCaching: [
      {
        // Same-origin GETs under the public media folders only: /api, /matchmake and room sockets
        // never match. Inline literals: Workbox serialises this function into sw.js, closures do
        // not survive.
        urlPattern: ({ url, sameOrigin, request }) =>
          sameOrigin &&
          request.method === 'GET' &&
          /^\/(animations|avatars|backgrounds|cards|cursors|icons|images|sleeves|sounds|tokens)\//.test(
            url.pathname,
          ),
        handler: 'CacheFirst',
        options: {
          cacheName: 'drasil-media',
          expiration: { maxEntries: 400, maxAgeSeconds: THIRTY_DAYS, purgeOnQuotaError: true },
          cacheableResponse: { statuses: [200] },
        },
      },
      {
        // Card images (`CARD_IMAGE_BASE_URL`, shared/src/types/card.ts). The host sends no CORS
        // headers, so `<img>` responses are opaque (status 0).
        urlPattern: ({ url, request }) =>
          url.origin === 'https://web-garage.takaotaku.de' &&
          request.method === 'GET' &&
          url.pathname.endsWith('.webp'),
        handler: 'CacheFirst',
        options: {
          cacheName: 'drasil-card-images',
          expiration: { maxEntries: 600, maxAgeSeconds: THIRTY_DAYS, purgeOnQuotaError: true },
          cacheableResponse: { statuses: [0, 200] },
        },
      },
    ],
  },
  devOptions: { enabled: false },
});

export default defineConfig({
  // Caches live in the root node_modules; workspaces never get their own (see package scripts:
  // --configLoader runner avoids the .vite-temp bundle next to this file).
  cacheDir: '../node_modules/.vite/frontend',
  plugins: [react(), babel({ presets: [reactCompilerPreset()] }), tailwindcss(), pwa],
  resolve: {
    // Lightswind CLI files import `@/lib/utils`.
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      // Untouched CLI file outside the strict typecheck, typed by src/lightswind.d.ts (ADR-077).
      '@lightswind/range-slider': fileURLToPath(
        new URL('./src/components/atoms/lightswind/range-slider.tsx', import.meta.url),
      ),
    },
  },
  server: {
    // Listen on all interfaces so the dev app is reachable from phones in the LAN.
    host: true,
    port: 5173,
    strictPort: true,
    // One origin for the browser (LAN dev from a phone): REST, the
    // Colyseus matchmaking (HTTP) and the room WebSocket all go through Vite to the backend.
    proxy: {
      '/api': { target: 'http://localhost:3000', changeOrigin: false },
      '/matchmake': { target: 'http://localhost:3000', changeOrigin: false },
      // Colyseus 0.18 room sockets: `ws://<host>/<processId>/<roomId>?…` (SDK `buildEndpoint`).
      // Two dot-free segments; only WebSocket upgrades are proxied — plain HTTP requests (SPA
      // routes like /decks/d1) bypass to Vite, and the HMR socket (`/?token=…`) never matches.
      '^/[\\w-]+/[\\w-]+(\\?.*)?$': {
        target: 'http://localhost:3000',
        ws: true,
        changeOrigin: false,
        bypass: (req) => (req.headers.upgrade?.toLowerCase() === 'websocket' ? undefined : req.url),
      },
    },
  },
});
