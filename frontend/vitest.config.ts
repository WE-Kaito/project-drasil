import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Unit tests of pure frontend modules (stores, relay, log, drop model). No DOM, no React plugins;
// Playwright covers the pages (`tests/e2e`).
export default defineConfig({
  cacheDir: '../node_modules/.vite/frontend-vitest',
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: { include: ['tests/unit/**/*.test.ts'], environment: 'node' },
});
