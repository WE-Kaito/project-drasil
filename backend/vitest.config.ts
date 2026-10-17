import { defineConfig } from 'vitest/config';

// Dummy, non-secret values so env.ts validates; no test reaches the DB or Discord.
export default defineConfig({
  // Cache in the root node_modules; `--configLoader runner` avoids a local .vite-temp.
  cacheDir: '../node_modules/.vite/backend',
  test: {
    env: {
      NODE_ENV: 'test',
      BACKEND_ORIGIN: 'http://localhost:3000',
      FRONTEND_ORIGIN: 'http://localhost:5173',
      DISCORD_CLIENT_ID: 'test-client-id',
      DISCORD_CLIENT_SECRET: 'test-client-secret',
      // Port 1 refuses connections: any accidental query fails loudly instead of hanging.
      DATABASE_URL: 'postgres://test:test@127.0.0.1:1/test',
    },
  },
});
