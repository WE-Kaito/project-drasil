# Project Drasil — agent rules

Browser-based, fan-made **manual** simulator for the Digimon Card Game (web + installable PWA). Clean rebuild of an existing app onto a new stack. This file is complete on its own; do not look for other docs unless the human names one.

## Goals

1. Same behavior as the old app, 1:1, including every quality-of-life automation. Cleaner structure, not different behavior.
2. Runs well on weak hardware.
3. One person can operate it.

## Product constraints

- **Manual simulator.** Server never enforces game rules; players do. No rules engine, ever.
- **Discord is the only identity.** Scope `identify` (+`email` only if the human says so). No `guilds`, no server-membership checks. Bans key on Discord user ID.
- **Clean cut.** New DB, no data migration, no dual-running.

## Stack (fixed — do not substitute)

Node 26 · TypeScript strict · npm workspaces `shared/` `backend/` `frontend/` · Colyseus (rooms) · Hono (REST) · Arctic (Discord OAuth2) + own cookie sessions · Neon Postgres + Drizzle (`pg` driver) · React 19.2 + React Compiler + Vite · Zustand · TanStack Query + native `fetch` · dnd-kit · Tailwind CSS v4 (sole styling) · Lightswind UI (source-first via CLI) · Font Awesome · Vitest / Colyseus test utils / Playwright · Prettier · Vercel (frontend) + Railway (backend).
Not used: Emotion, Axios, react-arrows, react-awesome-reveal, tsParticles, contexify, Lottie (unless an old asset is ported).

## Architecture rules

**Shared / game logic**
- All game-state transitions and automations are **pure functions in `shared/`**: `applyAction(state, action): GameState`. No React, no Colyseus, no `Date.now()`, no `Math.random()`; time and randomness arrive as action fields.
- `shared/src/types/state.ts` (`GameState`, `PlayerState`, `Zone`, `Card`, `Snapshot`) is human-approved. Change its shape only after proposing an ADR and getting approval. The `Action` union grows freely, one action per ported behavior.
- Indicators (attack/effect arrows) are game state: `Indicator { id, fromCardId, toCardId, kind }`, set via actions.

**Server**
- Colyseus is a **deterministic action relay**. `GameRoom` holds a plain `GameState` + `seq`. On a client action: check authority only (does this seat own that zone/card), resolve randomness server-side into the action, assign `seq`, apply the shared reducer, broadcast the enriched `ServerAction`. Send `snapshot { seq, state }` on join/reconnect and on request. No optimistic prediction on the client.
- `@colyseus/schema` only for room metadata (seats, connection status, names). Never for `GameState`.
- Hono + Colyseus run in **one process on one port**: Node `http` server from `@hono/node-server`'s `getRequestListener(app.fetch)`, Colyseus `WebSocketTransport({ server })` attached. `PORT` from env. `GET /health` → 200.
- Nothing may crash the process: the pg pool has an 'error' listener + 30 s idle timeout, Hono has `onError`, process guards log unhandledRejection (keep running) and uncaughtException (log, exit 1, platform restarts). No bare `setInterval`/floating promise without catch in rooms or routes.
- WebSocket auth: client passes the session token from `GET /api/auth/token` as `joinOptions.token`; `onAuth` validates it against the `sessions` table, loads the user, rejects missing or `banned`. REST uses the `drasil_session` HttpOnly cookie (`SameSite=Lax`, `Secure` in prod, `Domain` from `COOKIE_DOMAIN`), CORS `origin: FRONTEND_ORIGIN, credentials: true`.
- Backend runs TS directly with `tsx` (`dev`: `tsx watch`, `start`: `tsx`). No build step. Drizzle migrations in `backend/drizzle/`, committed; `drizzle-kit` uses `DATABASE_URL_UNPOOLED`, runtime uses `DATABASE_URL`.

**Frontend**
- **Components never import Colyseus.** Only `frontend/src/colyseus/adapter.ts` does: join with token, receive `snapshot`/`action`, apply the shared reducer, write **per-zone slices** into the Zustand game store; expose `sendAction(action)`.
- **Hover never enters React.** `hoverStore` is an external store; only the overview panel subscribes (`useSyncExternalStore`); `Card` toggles classes via `ref`. No `useStore(s => s.hoveredId)` in `Card`. Stack overview is precomputed on content change, not on hover.
- `cardRegistry`: plain `Map<cardId, HTMLElement>` filled by `Card` via ref callback, outside React state. `IndicatorLayer` (one SVG overlay over the board) reads positions from it and recomputes on `ResizeObserver`/scroll. Cards know nothing about indicators, hover, or animations.
- Zustand selectors return primitives or use `useShallow`.
- Atomic design, hard split: **atoms are dumb** (spread native props, no store hooks, no game knowledge); business components in `features/` connect atoms to stores/queries/adapter.
- Styling: Tailwind classes; dynamic card state via `data-*` attributes + Tailwind variants (`data-[tapped=true]:rotate-90`). No inline style objects on cards, no per-card Framer Motion instances. Rely on the React Compiler; don't hand-scatter `useMemo`/`memo`.
- **Liquid Glass** (Lightswind glass components) is the core visual language for panels, menus, dialogs, nav, buttons. Rules: `Card` is never glass; at most one glass layer over any pixel; glass tokens are CSS variables in `frontend/src/styles/tokens.css` (`--glass-blur`, `--glass-border`, `--glass-saturate`, `--glass-gradient`, `--glass-gradient-hover`, `--glass-gradient-neutral`, `--glass-tint`, `--glass-tint-neutral`); a `max-width: 767px` media query sets blur to 0 and gives panes a translucent tint (`--glass-tint`, transparent on desktop). No runtime "performance mode" or toggles.
- Background: Lightswind `ascii-wave` (Canvas) in the self-hosted **Digicode** font (`frontend/public/fonts/`, `document.fonts.load()` before first frame, character ramp limited to the font's glyphs), 30 fps cap, paused on `document.hidden` and while `hoverStore.dragging`, ≤ 0.5× DPR, fixed `pointer-events:none` layer at `z-index:0`.
- Indicators: Lightswind `animated-meteors-link` adapted inside `IndicatorLayer` — Bézier path between two registry elements, meteor trail time-boxed ≤ 1.2 s then static. The CLI-installed file under `components/atoms/lightswind/` stays untouched; adaptations live in our components.
- Lightswind components are added with `cd frontend && npx lightswind@latest add <name>`; afterwards delete any `frontend/package-lock.json` / `frontend/node_modules` the CLI created and run `npm install` at the root.
- Context menus are our own (`GlassMenu` atoms + `useContextMenu` hook). Never contexify.

**Repo**
- Dependencies: `frontend → shared`, `backend → shared`, nothing else. Never `frontend ↔ backend`.
- One `node_modules` and one lockfile at the root. Add deps with `npm install <pkg> -w <workspace>` from the root; dev tools for all with `-D -W`.
- Old code never enters this repo. The human pastes or points to old files per feature; read only that slice.

## Layout

```
shared/src/{types,reducers,automations,index.ts}  shared/tests
backend/src/{server.ts,rooms,http,auth,db}  backend/tests  backend/drizzle
frontend/src/{components/atoms/lightswind,components/{atoms,molecules,organisms,features},state,colyseus,data,styles/tokens.css,pwa}
docs/{progress.md,divergences.md,migration-notes.md,ADR.md}
```

## Performance budget (Chrome DevTools, 6× CPU throttle)

Hover sweep over 50 cards: no Long Task > 50 ms, zero React commits in the `Card` tree. Drag: ≥ 30 fps. One action re-renders only its zone. Idle board with wave + glass: main thread ≤ 30 % desktop, ≤ 10 % mobile viewport. Adding an indicator: zero `Card` commits. Design for this from the first component.

## Fidelity

- Translate **behavior** from the old code faithfully; rebuild **structure** freely. Copy only static assets verbatim.
- **Never fix or "improve" old behavior silently.** If the old code looks wrong, reproduce it, add an entry to `docs/divergences.md` (old / new / kind / approved: no), tell the human, wait.
- Every ported behavior gets a Vitest case on the shared reducer. Prefer reducer tests over e2e tests.

## Tests

`shared/` → Vitest (every reducer branch, every automation, deck rules). `backend/rooms` → Colyseus test utils (auth accept/reject, action → broadcast, snapshot on reconnect, authority). Frontend pages → Playwright (auth states, deckbuilder, card browser, lobby; session seeded directly, Discord never exercised).

## Workflow per session

1. One feature or one behavior per session. Check prerequisites: state approved before board work; `hoverStore` + `cardRegistry` before the first `Card`; DB + migration before anything persisted; auth before any authenticated page.
2. Propose a plan first (capabilities needed vs. existing, files, tests, every 🛑) and **wait for approval**.
3. Build `shared` → backend → frontend. Install deps with the code that uses them.
4. **🛑 HUMAN STEP** = anything outside the code (accounts, secrets, env vars, OAuth redirects, DNS, deploy settings). Stop, say exactly what to do, wait. Never stub or invent credentials. The human may say "follow runbook C<n>"; then read only that section of `DRASIL-HANDBOOK.md`.
5. Tests green at the right layer. Prettier clean.
6. Append to `docs/migration-notes.md` (old code provided → what it told us; files created; assets copied; divergences), update `docs/progress.md`, add `docs/ADR.md` entries for non-trivial choices (decision / alternatives / why / date). Commit with a conventional message. Stop.

## Env variables (names are fixed)

Backend: `PORT` `NODE_ENV` `DATABASE_URL` `DATABASE_URL_UNPOOLED` `BACKEND_ORIGIN` `FRONTEND_ORIGIN` `COOKIE_DOMAIN` `DISCORD_CLIENT_ID` `DISCORD_CLIENT_SECRET` `ADMIN_DISCORD_IDS` `DISCORD_WEBHOOK_URL` (optional; report webhook, human 2026-11-11) `DISCORD_BOT_TOKEN` `DISCORD_FEED_CHANNEL_ID` (optional; home Discord feed, human 2026-11-13). Frontend: `VITE_API_URL` `VITE_WS_URL`. Keep `.env.example` at the root current whenever one is added.

Deployment: see `docs/deployment.md`; until the custom domain exists, Vercel proxies `/api/*` to Railway (interim, ADR-055: empty `VITE_API_URL`, `BACKEND_ORIGIN` = the Vercel URL).