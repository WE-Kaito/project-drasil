import { fileURLToPath } from 'node:url';
import babel from '@rolldown/plugin-babel';
import tailwindcss from '@tailwindcss/vite';
import react, { reactCompilerPreset } from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  // Caches live in the root node_modules; workspaces never get their own (see package scripts:
  // --configLoader runner avoids the .vite-temp bundle next to this file).
  cacheDir: '../node_modules/.vite/frontend',
  plugins: [react(), babel({ presets: [reactCompilerPreset()] }), tailwindcss()],
  resolve: {
    // Lightswind CLI files import `@/lib/utils`.
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    port: 5173,
    strictPort: true,
    // One origin for the browser (LAN dev from a phone: `npm run dev:frontend:lan`): REST, the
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
