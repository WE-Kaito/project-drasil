# Migration notes

## Login route + gated home (F3, F5-min, F6, F7) — 2026-10-17

### Old code provided (intent only)

- none, greenfield

### Created / changed

- `.env.example` — every env variable with an empty value and a one-line comment.
- `.gitignore` — ignore `*.tsbuildinfo` (written by `tsc -b` now that `tsBuildInfoFile` is gone).
- `.prettierignore` — skip untouched Lightswind CLI files, `frontend/src/lib/utils.ts` and generated `backend/drizzle`.
- `package.json` / `package-lock.json` — root dev dependency `@playwright/test`.
- `shared/package.json` — `vitest run --passWithNoTests` so root `npm test` passes before shared tests exist.
- `shared/src/types/api.ts`, `shared/src/index.ts` — `MeUser` / `BannedResponse` contract of `GET /api/me`.
- `backend/package.json` — deps; `dev` with `--env-file-if-exists=.env` (tsx forwards it to Node), `db:generate` / `db:migrate` via `node --env-file=.env` + drizzle-kit.
- `backend/src/server.ts` — one `http` server: `/matchmake/*` to Colyseus, rest to Hono; Colyseus WebSocket transport on the same server; Colyseus CORS restricted to `FRONTEND_ORIGIN`; no rooms yet.
- `backend/src/http/app.ts` — Hono app: CORS on `/api/*`, `GET /health`, Better Auth on `/api/auth/*`, `GET /api/me`.
- `backend/src/auth/auth.ts` — Better Auth config (Drizzle adapter, Discord `identify` only, additional user fields, cookie attributes, user-create hook).
- `backend/src/auth/discordIdentity.ts` — placeholder email `<discordId>@discord.invalid` and its inverse.
- `backend/src/db/schema.ts`, `backend/src/db/client.ts`, `backend/drizzle.config.ts` — Drizzle schema (Better Auth tables + discordId/banned/banReason), `pg` pool, drizzle-kit config.
- `backend/drizzle/0000_auth_tables.sql` + `meta/` — generated migration.
- `backend/vitest.config.ts` (cache in root `node_modules/.vite/backend`, test script with `--configLoader runner`), `backend/tests/http.test.ts`, `backend/tests/discordIdentity.test.ts` — HTTP and identity tests (no DB, no network).
- `frontend/package.json` — deps, `test:e2e`; Vite scripts use `--configLoader runner` so no `frontend/node_modules/.vite-temp` is created.
- `frontend/vite.config.ts` — `cacheDir` in root `node_modules/.vite/frontend`, React Compiler via `@rolldown/plugin-babel` + `reactCompilerPreset`, Tailwind plugin, `@` alias, port 5173 with `strictPort`, `/api` proxy.
- `frontend/tsconfig.app.json` / `tsconfig.node.json` — no `tsBuildInfoFile`; `@/*` path; `isolatedModules` instead of `verbatimModuleSyntax`; node config covers Playwright files.
- `frontend/index.html` — `class="dark"` on `<html>`.
- `frontend/src/index.css` — Tailwind import, tokens import, class-based `dark` variant, dark body.
- `frontend/src/styles/tokens.css` — glass tokens, mobile media query, Digicode `@font-face` (font file not added yet).
- `frontend/src/vite-env.d.ts` — typed `VITE_API_URL` / `VITE_WS_URL`.
- `frontend/src/components/atoms/lightswind/liquid-glass-card.tsx`, `liquid-glass-button.tsx`, `frontend/src/lib/utils.ts` — Lightswind CLI output, untouched.
- `frontend/src/components/atoms/GlassPanel.tsx`, `GlassButton.tsx` — our glass atoms over Lightswind, token-driven.
- `frontend/src/auth/authClient.ts` — Better Auth React client.
- `frontend/src/data/useMe.ts` — TanStack Query hook for `/api/me`.
- `frontend/src/components/features/auth/LoginPage.tsx`, `RequireAuth.tsx`, `frontend/src/components/features/home/HomePage.tsx` — routes.
- `frontend/src/main.tsx` — QueryClient + BrowserRouter + routes; `App.tsx` removed.
- `frontend/playwright.config.ts`, `frontend/tests/e2e/auth.spec.ts` — e2e specs with mocked `/api/me` on dedicated port 5179 (`--strictPort`, never reusing a server), because another local app was listening on 5173.
- `docs/ADR.md`, `docs/progress.md`, this file.

### Assets copied verbatim

- none

### Divergences logged

- none

### Notes

- The Lightswind CLI also created `src/hooks/use-mobile.tsx`, `src/hooks/use-toast.tsx` and a standalone `src/lightswind.css`; none is used, all were removed. `lightswind init` was not run because it installs every component. The npm package `lightswind` is not used (source-first) and was not kept.
- The meta-package `colyseus` was replaced by `@colyseus/core` (it pulled in auth, tools, monitor, playground and Redis drivers).
- The Neon database is not empty: it holds tables from the reverted earlier attempt (`account`, `blocked_account`, `card` with rows, `deck`, `session`, `user`, `verification`) and an empty `drizzle.__drizzle_migrations`. `db:migrate` fails on them. Nothing was dropped; the human decides.
