import { defineConfig, devices } from '@playwright/test';

// The backend is never started: specs mock `/api/me` with page.route. Discord is never exercised.
// A dedicated port with --strictPort, so a dev server already running on 5173 is never reused.
const port = 5179;

// The home page embeds the Discord server widget (iframe on discord.com): specs stay offline, so
// Chromium resolves discord.com to nothing (the frame fails fast, the page is unaffected).
const offline = { launchOptions: { args: ['--host-resolver-rules=MAP discord.com ~NOTFOUND'] } };

export default defineConfig({
  testDir: './tests/e2e',
  use: { baseURL: `http://localhost:${port}` },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], ...offline },
      testIgnore: /game-perf\.spec\.ts/,
    },
    // The perf gate runs after every other spec, alone: parallel workers would skew the CPU timing.
    {
      name: 'perf',
      use: { ...devices['Desktop Chrome'], ...offline },
      testMatch: /game-perf\.spec\.ts/,
      dependencies: ['chromium'],
    },
  ],
  webServer: {
    command: `npx vite --configLoader runner --port ${port} --strictPort`,
    url: `http://localhost:${port}`,
    reuseExistingServer: false,
  },
});
