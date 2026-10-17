import { defineConfig } from 'vitest/config';

// Non-secret fixtures so the auth module can be imported; no test reaches the DB or Discord.
export default defineConfig({
  // Cache in the root node_modules; `--configLoader runner` avoids a local .vite-temp.
  cacheDir: '../node_modules/.vite/backend',
  test: {
    env: {
      NODE_ENV: 'test',
      FRONTEND_ORIGIN: 'http://localhost:5173',
      BETTER_AUTH_URL: 'http://localhost:3000',
      BETTER_AUTH_SECRET: 'test-secret-test-secret-test-secret-0000',
      DATABASE_URL: 'postgres://test:test@127.0.0.1:1/test',
    },
  },
});
