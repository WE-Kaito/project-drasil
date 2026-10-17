# Project Drasil — Rebuild Handbook

> **Single source of truth.** Four parts:
> **A — Architecture:** every decision, with the reasoning, so nothing is re-argued.
> **B — Order of operations:** what must exist before what. Not a roadmap; a dependency list you check against before prompting a feature.
> **C — Setup runbooks:** step-by-step instructions for the repo and every external service (Neon, Discord, auth env, Railway, Vercel, domain/DNS, GitHub Actions, fonts). Written for someone doing this the first time.
> **D — Working with Claude:** session protocol, prompt templates, log files, `CLAUDE.md`.
>
> **Who reads what:** this handbook is for you. Claude reads `CLAUDE.md` (separate file, auto-loaded) and, only when you tell it to, a specific runbook section of Part C. Nothing else from here goes into Claude's context.
>
> Platform UIs change. If a button in Part C has a slightly different label, look for the equivalent; the concept does not change.

---

# Part A — Architecture

## A1. Product constraints (non-negotiable)

- **Manual simulator.** The server never enforces game rules. Players move cards; the server relays actions and keeps authoritative state; players police the rules. **No rules engine.**
- **Every existing QoL automation survives 1:1** (auto-shuffle, auto-draw, counters, memory gauge, tokens, reveal/peek, log, sounds, …). Ported one at a time (Part D), never silently dropped or "improved".
- **Discord is the only identity.** Scope `identify` (+ `email` only if you approve). No `guilds`, no server-membership gating. Bans key on the Discord user ID.
- **Clean cut.** New database, no data migration, no dual-running backends. Users re-register via Discord.
- **Solo-maintainable.** Every choice is weighed against "one person can run this on a Sunday evening."

## A2. Stack

| Concern | Decision | Note |
|---|---|---|
| Language | TypeScript, strict, everywhere | |
| Runtime | **Node 25** | `.nvmrc` = `25`, `engines` `>=25` in root `package.json`. Note: odd Node lines are not LTS and leave maintenance after ~8 months; if Railway or `setup-node` stop offering 25, move `.nvmrc` to the next line — nothing else depends on it. |
| Monorepo | npm workspaces: `shared/`, `backend/`, `frontend/` | One `node_modules`, one lockfile, both at the root. Never `npm install` inside a workspace folder. |
| Realtime | **Colyseus** | Used as an **action relay** (D2), not as a state-sync engine. |
| REST | **Hono** via `@hono/node-server` | Same process and port as Colyseus (D5). |
| Auth | **Arctic** (Discord OAuth2 client) + own `users`/`sessions` tables and cookie | Single provider, scope `identify` only; Better Auth needs an email, which `identify` does not return. Cookie sessions for REST on same-site subdomains (D12); explicit token for WebSocket (D1). |
| DB | **Neon (Postgres) + Drizzle** with `pg` driver | Long-running Node server → plain `pg`, not the serverless driver. |
| Frontend | React 19.2 + React Compiler + Vite | Compiler handles memoization; it does not replace the hover rule (G3). |
| Client state | Zustand | |
| Client data | TanStack Query + native `fetch` (`credentials: 'include'`) | No Axios. |
| Drag & drop | dnd-kit (sole library) | |
| Styling | **Tailwind CSS v4** (sole system) via `@tailwindcss/vite` | No Emotion, no CSS-in-JS. |
| Components | **Lightswind UI**, source-first via CLI | Files land in `frontend/src/components/atoms/lightswind/`; we own them. Framer Motion / GSAP only as peer deps of components actually added. |
| Design language | **Liquid Glass** core atoms (D9) | Never on `Card`; blur off on mobile screens. |
| Background | Lightswind **ASCII Wave** in the **Digicode** font (D10) | Canvas-based. |
| Indicators | Lightswind **Animated Meteors Link** (D11) | Replaces react-arrows. |
| Icons | Font Awesome | |
| Delivery | Web + installable PWA | |
| Deploy | Vercel (frontend) + Railway (backend), push-to-deploy | No Dockerfile, no deploy CI. |
| Domain | **Own domain, two subdomains** `app.` and `api.` (D12) | Required for cookies to work in production. |
| Tests | Vitest (shared) · Colyseus test utils (rooms) · Playwright (auth + non-realtime pages) | Section A5. |
| Formatting / docs | Prettier (root config) · JSDoc only where not self-explanatory | |

## A3. Decisions (D1–D12)

### D1. WebSocket auth uses an explicit session token, not the cookie
After login the client fetches its session token from `GET /api/auth/token` (cookie-authenticated) and passes it as `joinOptions.token`. `Room.onAuth(client, options)` validates it against our `sessions` table, loads the user, rejects if missing or `banned`, and attaches `{ userId, discordId, displayName }` to the client. Works regardless of cookie/site configuration; nothing changes if the domain setup changes.

### D2. Colyseus is a deterministic action relay; game state is a plain object
- The room holds `state: GameState` (plain object) and `seq: number`.
- Client sends `{ type, payload }`. Room checks **authority only** (does this seat own this zone/card), resolves **all randomness server-side** (shuffle order, dice, coin) and embeds the result into the action, assigns `seq`, applies `applyAction(state, action)` from `shared/`, **broadcasts the enriched `ServerAction`**.
- Every client applies the identical reducer → identical state by construction.
- On join/reconnect the room sends `snapshot { seq, state }`; a client seeing `seq !== last + 1` requests a snapshot.
- **No optimistic client prediction in v1.**
- Colyseus `@colyseus/schema` is used **only** for room metadata (seats, connection status, names). `GameState` never touches Schema.

### D3. State shape is designed once; the action list grows per feature
`shared/types/state.ts` (`GameState`, `PlayerState`, `Zone`, `Card`, `Snapshot`) is derived directly from the old Java state classes, with a JSDoc per field pointing to its Java origin, and **approved by you as a TypeScript file** (no prose spec). Afterwards its shape changes only via ADR. The `Action` union starts minimal (`moveCard`, `flipCard`, `tapCard`, `setCounter`, `shuffleZone`) and grows one action per ported behavior — that is a normal feature step, not an ADR.

### D4. Fidelity: play-and-port + divergence log
- **Play-and-port:** you use one behavior in the old app, then prompt "port this" and **hand Claude the relevant old code yourself** (paste the file(s), or give a path outside the repo). The old repo is **not** part of this repository — no submodule, no copy — so Claude only ever sees the slice you give it and context stays small. Claude ports that one behavior with a reducer test; you compare side by side. The old app running next to the new one is the spec.
- **`docs/divergences.md`:** every knowing behavior difference ("suspected old bug — kept" / "old bug — fixed with approval"). Claude never fixes old behavior without an entry and your approval.

### D5. One backend process
Node `http` server created from Hono's request listener (`@hono/node-server` → `getRequestListener(app.fetch)`), Colyseus `WebSocketTransport({ server })` attached to it. One Railway service, one port (`process.env.PORT`), one URL. `GET /health` returns 200 for Railway's health check.

### D6. Translate behavior, rebuild structure
Old code is reference for intent. Structure (classes, components, message parsing) is never copied. Behavior (reducer branches, automation rules) is translated as faithfully as possible. Static assets (card JSON, images, fonts) are copied verbatim.

### D7. Performance is a measurable budget
Measured manually in Chrome DevTools at **6× CPU throttling**, recorded in `docs/progress.md`, once at desktop width and once at a mobile viewport (D9):
- Hover sweep across 50 on-board cards: no Long Task > 50 ms, **zero React commits** in the `Card` tree.
- Dragging a card: ≥ 30 fps sustained.
- Applying one action re-renders only the affected zone (React DevTools "highlight updates").
- Idle board (ASCII Wave running, glass zones, 50 cards): main thread ≤ 30 % busy on desktop; ≤ 10 % at mobile viewport (no blur).
- Adding an indicator (D11): zero React commits in the `Card` tree.

### D8. One feature per session, fixed workflow
Plan → approval → halt at 🛑 → `shared` → backend → frontend → tests at the right layer → logs → commit. Details in Part D.

### D9. Liquid Glass is the core component language; blur is desktop-only
Lightswind's liquid-glass components (glass button, card/panel, login card, navigation, containers) are installed source-first and become the core atoms `GlassPanel`, `GlassButton`, `GlassMenu`, `GlassDialog`, `GlassNav`. Zones, overview panel, context menu, lobby, deckbuilder, profile are built from them.

`backdrop-filter: blur()` re-blurs whatever is behind it every frame; an animated background behind glass means every frame. Therefore:
- **`Card` is never glass.** Opaque, GPU-cheap, hand-written Tailwind atom.
- **At most one glass layer over any pixel.** No glass inside glass on the board.
- **Glass tokens are CSS variables** (`--glass-blur`, `--glass-tint`, `--glass-border`) in `frontend/src/styles/tokens.css`.
- **No blur on mobile screens.** One media query in `tokens.css` (`max-width: 767px`) sets `--glass-blur: 0px` and sets `--glass-tint` (transparent on desktop) to a translucent colour so panes stay readable without blur. No user setting, no runtime switch, no second component set — the same atoms simply render without blur below the breakpoint. Browser-level `prefers-reduced-motion` is respected by the animation CSS as usual; that is a browser setting, not ours.

### D10. ASCII Wave in Digicode is the signature background
Lightswind `ascii-wave` (Canvas, draws characters instead of pixels) as the shell background (landing, lobby, board backdrop), drawn in the **Digicode** font (TwoNineFive, 56 glyphs, listed as free for commercial use; the license file inside the download is checked and recorded in `ADR.md` before shipping).
- Self-hosted `woff2` in `frontend/public/fonts/`; `await document.fonts.load('16px Digicode')` **before** the first canvas frame.
- Character ramp restricted to code points that exist in the font's 56 glyphs.
- **30 fps cap**, pause on `document.hidden`, pause while a card drag is in progress (`hoverStore.dragging`), render at ≤ 0.5× device pixel ratio.
- Fixed, `pointer-events: none`, `z-index: 0` layer. The board never sits inside it.

### D11. Animated Meteors Link replaces react-arrows
Lightswind `animated-meteors-link` connects two DOM elements with a curved Bézier path and animates a meteor trail with impact sparks and color themes. This is the attack/effect indicator. What we take from it: **one SVG overlay above the board, paths from the two elements' bounding rects via refs, animation on the path — never on the cards.**
- Indicators are **game state**: `Indicator { id, fromCardId, toCardId, kind }` in `GameState`, set via actions (`addIndicator`, `clearIndicators`). Both players see the same indicators by construction (D2).
- One `IndicatorLayer` organism renders all links into one absolutely positioned SVG. Card positions come from a **card-DOM registry** (`Map<cardId, HTMLElement>`, filled by `Card` via a `ref` callback, held outside React state), recomputed on `ResizeObserver` / board scroll, not per render.
- **Cards never know about indicators.** No prop, no class, no re-render.
- Trail + sparks are time-boxed (≤ 1.2 s), then the link settles to a static path.
- Claude installs via CLI, reads the source, adapts in `IndicatorLayer`; the Lightswind file under `atoms/lightswind/` stays untouched.

### D12. Own domain with `app.` and `api.` subdomains; cookies are same-site
Vercel gives `something.vercel.app`, Railway gives `something.up.railway.app`. Those are **different sites**, so a session cookie set by the API is not sent by the browser on `fetch` from the frontend (Lax blocks it; `SameSite=None` is blocked by Safari's third-party-cookie policy). This is the classic "works locally, breaks in prod", and the fix is not code, it is DNS:
- Buy one domain (≈ 10 €/year). Frontend at `app.<domain>`, backend at `api.<domain>`. Same registrable domain = same site = cookies work with `SameSite=Lax; Secure; Domain=.<domain>`.
- Locally, `localhost:5173` and `localhost:3000` are already same-site (ports are ignored), and the Vite dev proxy makes `/api` same-origin anyway.
- WebSocket auth stays token-based (D1) regardless.

## A4. Guidelines (G1–G9)

- **G1. Pure `shared/`.** No React, Colyseus, `Date.now()`, `Math.random()` in reducers/automations. Time and randomness arrive as action fields.
- **G2. Atoms are dumb.** Spread native props, integrate icons and Lightswind visuals, know nothing about game state. Business components (`features/`) wrap them and connect to Zustand / TanStack Query / the adapter.
- **G3. Hover and hot-path visuals never enter React.** No `useStore(s => s.hoveredId)` in `Card`. Hover lives in `hoverStore` (external store); only the overview panel subscribes via `useSyncExternalStore`; cards toggle classes via `ref`. Dynamic card styling via `data-*` attributes and Tailwind variants (`data-[tapped=true]:rotate-90`) — never inline style objects or per-card Framer Motion instances. Precompute stack overview on content change, not on hover.
- **G4. Zustand selectors return primitives or use `useShallow`.** The compiler does not fix unstable selectors.
- **G5. Components never import Colyseus.** Only `frontend/src/colyseus/`.
- **G6. Authority, not rules, on the server.** Reject actions on zones the seat does not own; nothing else.
- **G7. No silent behavior changes.** Divergence log + approval, always.
- **G8. JSDoc only where the signature does not explain itself**, minimal `@example` on non-obvious hooks/components. Prettier on save.
- **G9. Dependencies land with their first use**, with an ADR entry when a real alternative existed.

## A5. Testing layers

| Layer | Tool | Covers | Never covers |
|---|---|---|---|
| `shared/` | Vitest | every reducer branch, every automation, deck rules | React, Colyseus |
| `backend/rooms` | Colyseus test utils | join/auth accept/reject, action → broadcast, snapshot on reconnect, authority | game logic |
| `frontend` pages | Playwright | auth states, deckbuilder, card browser, lobby up to joining | the live board, Discord's OAuth (session seeded directly) |
| perf | manual, DevTools 6× | D7 budget | — |

When in doubt, add a reducer test, not an e2e test. CI: one GitHub Actions workflow on PRs running Vitest + Colyseus tests (C10). Deployment stays push-to-deploy.

## A6. Repository layout and dependency direction

```
project-drasil/
├── DRASIL-HANDBOOK.md
├── CLAUDE.md                        ← ~15 lines, Appendix D5
├── docs/
│   ├── progress.md                  ← what exists, perf results
│   ├── divergences.md
│   ├── migration-notes.md           ← per feature: old files read, new files created
│   └── ADR.md
├── .nvmrc  .prettierrc  .prettierignore  .gitignore  .env.example
├── tsconfig.base.json  package.json  package-lock.json
├── .github/workflows/test.yml
├── shared/
│   └── src/ types/ reducers/ automations/ index.ts   + tests/
├── backend/
│   └── src/ server.ts rooms/ http/ auth/ db/         + tests/  drizzle/ (migrations)
└── frontend/
    ├── index.html  vite.config.ts
    ├── public/fonts/ (Digicode woff2 + license)  public/icons/ (PWA)
    └── src/
        ├── components/atoms/lightswind/   ← CLI-installed, owned, rarely edited
        ├── components/atoms|molecules|organisms|features/
        ├── state/      ← Zustand stores + hoverStore + cardRegistry
        ├── colyseus/   ← the only importer of the Colyseus client
        ├── data/       ← TanStack Query hooks
        ├── styles/tokens.css  ← glass tokens, perf-mode switch, @font-face
        └── pwa/
```

Dependency direction: `frontend → shared`, `backend → shared`. Never the reverse, never `frontend ↔ backend`.

---

# Part B — Order of operations

You prompt features in whatever order you like. This table tells you what has to exist first. Before prompting, find your feature's row and check its prerequisites in `docs/progress.md`. If one is missing, Claude builds that minimal slice first in the same session.

## B1. Foundations (once, in this order)

| # | Foundation | Depends on | Runbook |
|---|---|---|---|
| F1 | Local tooling (Node 25, IntelliJ plugins, git) | — | C1 |
| F2 | Repo + monorepo skeleton, `docs/`, `CLAUDE.md` | F1 | C2 |
| F3 | Tailwind v4 + Lightswind init + tokens.css + React Compiler | F2 | C3 |
| F4 | `shared/types/state.ts` approved + minimal actions + reducers + Vitest (you provide the old Java state classes and message handler) | F2 | D2 (prompt) |
| F5 | Backend process: Hono + Colyseus on one port, `/health`, `GameRoom` relay + snapshot, Colyseus test | F4 | C6 for env layout, D2 (prompt) |
| F6 | Neon project + `DATABASE_URL` + Drizzle client + first migration | F5 | C4 |
| F7 | Discord app + Arctic + own sessions + `/api/auth/*` + `useMe()` + login/logout UI | F6, F3 | C5, C6 |
| F8 | Domain + DNS, Railway, Vercel, production env, CORS/cookies | F7 | C7, C8, C9 |
| F9 | GitHub Actions PR test workflow | F4, F5 | C10 |

## B2. Feature prerequisites

| Feature type | Needs | Typical examples |
|---|---|---|
| Static/marketing page (landing) | F3 | landing, about, rules link |
| Authenticated REST page | F7 | profile, deckbuilder, card browser, settings |
| Anything writing to the DB | F6 + a Drizzle migration for the table | decks, bans, match history |
| Lobby / room list | F5, F7 | lobby, create/join room |
| Board core (move/flip/tap) | F4, F5, F7, adapter (`colyseus/adapter.ts`), `hoverStore`, `cardRegistry`, `Card` atom | first playable board |
| Any QoL behavior | Board core | counters, shuffle, tokens, reveal, log, sounds |
| Indicators (arrows) | Board core, `IndicatorLayer` (D11) | attack arrow, effect target |
| Context menu | Board core, `GlassMenu` atom + `useContextMenu` hook (built by the first behavior that needs a menu) | all right-click actions |
| Background / visual polish | F3, D10 assets (Digicode font, C11) | ASCII Wave, glass shell |
| Bans / admin | F7, `ADMIN_DISCORD_IDS` env | ban list, unban |
| PWA | F8 (needs HTTPS), icons | manifest, service worker |

## B3. Hard "before" rules

1. `state.ts` is approved **before** any board feature.
2. `hoverStore` and `cardRegistry` exist **before** the first `Card` is rendered on a board.
3. Domain and DNS are set **before** you try to log in on the deployed app (D12). Do not debug production cookies without them.
4. Discord redirect URIs are registered **before** the first login attempt on each environment (local, prod).
5. Perf gate (D7) is run **before** you call the board core done, and again after animations/indicators.
6. Never run `npm install` inside a workspace folder (see C2 "if you did anyway").
7. Old code never enters this repository. You paste or point to it per feature; Claude reads only that slice.
8. Old app is switched off only after the checklist in D6 is complete.

---

# Part C — Setup runbooks

Each runbook: *when*, *steps*, *verify*, *common mistakes*. Do them as you reach them in Part B. Secrets go into a password manager first, then into `.env` files (never into git).

## C1. Local tooling

1. **Node 25.** Install `fnm` (or `nvm`), then `fnm install 25 && fnm use 25`. Verify: `node -v` → `v25.x`, `npm -v` ≥ 11.
2. **IntelliJ IDEA:** Settings → Plugins → ensure *JavaScript and TypeScript*, *Node.js*, *Prettier* are enabled. Settings → Languages & Frameworks → JavaScript → Prettier → set "Automatic Prettier configuration", tick "Run on save" and "Run on 'Reformat Code'".
3. **Git + GitHub:** `git -v`; IntelliJ Settings → Version Control → GitHub → add account. Set `git config --global init.defaultBranch main`.
4. **Two terminals** you will always have open: one for `backend`, one for `frontend`.

Verify: `node -v`, `npm -v`, `git -v` all print versions.

## C2. Repository and monorepo skeleton

**Steps**

1. Create an empty **private** GitHub repo `project-drasil` (no README, no .gitignore — you'll add them).
2. Locally:
   ```bash
   mkdir project-drasil && cd project-drasil && git init
   echo 25 > .nvmrc
   mkdir -p shared/src shared/tests backend/src backend/tests frontend docs
   ```
3. **Root `package.json`:**
   ```json
   {
     "name": "project-drasil",
     "private": true,
     "engines": { "node": ">=25" },
     "workspaces": ["shared", "backend", "frontend"],
     "scripts": {
       "dev:backend": "npm run dev -w backend",
       "dev:frontend": "npm run dev -w frontend",
       "test": "npm test --workspaces --if-present",
       "typecheck": "npm run typecheck --workspaces --if-present",
       "format": "prettier --write ."
     }
   }
   ```
4. **`tsconfig.base.json`:**
   ```json
   {
     "compilerOptions": {
       "strict": true,
       "target": "ES2022",
       "module": "ESNext",
       "moduleResolution": "Bundler",
       "esModuleInterop": true,
       "skipLibCheck": true,
       "forceConsistentCasingInFileNames": true,
       "noUncheckedIndexedAccess": true
     }
   }
   ```
5. **`shared/package.json`:**
   ```json
   {
     "name": "@drasil/shared",
     "version": "0.0.0",
     "private": true,
     "type": "module",
     "exports": { ".": "./src/index.ts" },
     "scripts": { "test": "vitest run", "typecheck": "tsc --noEmit" }
   }
   ```
   `shared/tsconfig.json`: `{ "extends": "../tsconfig.base.json", "include": ["src", "tests"] }`. `shared/src/index.ts`: `export {};` for now.
6. **`backend/package.json`:**
   ```json
   {
     "name": "@drasil/backend",
     "version": "0.0.0",
     "private": true,
     "type": "module",
     "scripts": {
       "dev": "tsx watch src/server.ts",
       "start": "tsx src/server.ts",
       "test": "vitest run",
       "typecheck": "tsc --noEmit",
       "db:generate": "drizzle-kit generate",
       "db:migrate": "drizzle-kit migrate"
     }
   }
   ```
   `backend/tsconfig.json`: `{ "extends": "../tsconfig.base.json", "compilerOptions": { "types": ["node"] }, "include": ["src", "tests"] }`.
   Running TS directly with `tsx` in production is a deliberate simplification (no build step, no `dist/`); recorded in ADR.
7. **Frontend:** `npm create vite@latest frontend -- --template react-ts` (choose React + TypeScript). Delete the demo content (`App.css`, logo assets, `App.tsx` body). Set `"name": "@drasil/frontend"` in `frontend/package.json` and add `"typecheck": "tsc --noEmit"`. Make `frontend/tsconfig.app.json` extend `../tsconfig.base.json`.
8. **Root-level tooling:**
   ```bash
   npm install -D -W prettier typescript tsx vitest @types/node
   ```
   `.prettierrc`: `{ "semi": true, "singleQuote": true, "printWidth": 100, "trailingComma": "all" }`. `.prettierignore`: `node_modules`, `dist`, `package-lock.json`.
9. **`.gitignore`:** `node_modules/`, `dist/`, `.env`, `.env.*`, `!.env.example`, `*.log`, `.DS_Store`, `playwright-report/`, `test-results/`.
10. **Docs:** create empty `docs/progress.md`, `docs/divergences.md`, `docs/migration-notes.md`, `docs/ADR.md`. Copy this file in as `DRASIL-HANDBOOK.md` (for you; Claude reads it only when you point it at a section). Copy `CLAUDE.md` (delivered alongside this handbook) to the repo root — that is what Claude reads automatically.
11. `npm install` at root. Commit: `chore: monorepo skeleton`. Add remote, push.

**Verify**
- Exactly one `node_modules/` and one `package-lock.json`, both at root. No old code anywhere in the repo.
- `npm run dev:frontend` opens the Vite page at `http://localhost:5173`.
- `npm run typecheck` passes.

**Common mistakes**
- **You ran `npm install` inside `frontend/` or `backend/`.** Symptoms: a second `package-lock.json` or `node_modules/` inside the folder, "module not found" for `@drasil/shared`. Fix: delete both stray items, run `npm install` at root.
- Adding a dependency: always `npm install <pkg> -w frontend` (or `-w backend`, `-w shared`) **from the root**. Dev tools for everything: `npm install -D -W <pkg>`.
- Forgetting `"type": "module"` → ESM/CJS import errors in backend.

## C3. Tailwind v4, Lightswind, tokens, React Compiler

**When:** F3, before the first UI feature.

1. **Tailwind v4:**
   ```bash
   npm install -w frontend tailwindcss @tailwindcss/vite
   ```
   `frontend/vite.config.ts`:
   ```ts
   import { defineConfig } from 'vite';
   import react from '@vitejs/plugin-react';
   import tailwindcss from '@tailwindcss/vite';

   export default defineConfig({
     plugins: [
       react({ babel: { plugins: [['babel-plugin-react-compiler', {}]] } }),
       tailwindcss(),
     ],
     server: {
       proxy: {
         '/api': { target: 'http://localhost:3000', changeOrigin: false },
       },
     },
   });
   ```
   `frontend/src/index.css` first line: `@import "tailwindcss";` then `@import "./styles/tokens.css";`.
2. **React Compiler:** `npm install -D -w frontend babel-plugin-react-compiler`. (Already wired above.)
3. **Lightswind:**
   ```bash
   npm install -w frontend lightswind
   cd frontend && npx lightswind@latest init && cd ..
   ```
   The CLI detects Vite and creates `src/components/lightswind/`, `src/lib/utils.ts`, `src/hooks/`, and touches your CSS. Afterwards **move** `src/components/lightswind/` to `src/components/atoms/lightswind/` and fix the alias the CLI configured, or configure the CLI's target path if it asks. Then: **if the CLI created `frontend/package-lock.json` or `frontend/node_modules/`, delete both and run `npm install` at root** (C2 mistake #1).
   Add components later with `cd frontend && npx lightswind@latest add <name>` — same cleanup rule every time. Claude does this as part of features; you don't need to.
   Optional MCP for Claude Code: `npx lightswind mcp init` (lets Claude browse the component catalog from inside a session).
4. **`frontend/src/styles/tokens.css`:**
   ```css
   :root {
     --glass-blur: 14px;
     --glass-tint: transparent;
     --glass-border: rgba(255, 255, 255, 0.25);
   }
   /* mobile screens: no backdrop blur, semi-opaque panes instead (D9) */
   @media (max-width: 767px) {
     :root {
       --glass-blur: 0px;
       --glass-tint: rgb(8 58 84 / 0.55);
     }
   }
   @font-face {
     font-family: 'Digicode';
     src: url('/fonts/Digicode-Regular.woff2') format('woff2');
     font-display: block;
   }
   ```
   Glass atoms read these variables; nothing else hard-codes blur or alpha.

**Verify:** a `<div className="p-4 rounded-xl backdrop-blur-[var(--glass-blur)] bg-[var(--glass-tint)]">` renders as glass on desktop; narrowing the window below 768 px turns it solid.

## C4. Neon (Postgres) + Drizzle

**When:** F6, first feature that stores data (usually auth).

1. **Create the project:** neon.tech → Sign up (GitHub login is fine) → *New Project* → name `drasil`, Postgres 17 (or latest), **region: pick the one closest to the Railway region you'll use** (e.g. both in EU-West or both in US-East). Free tier is enough to start.
2. **Connection strings:** Project → *Connect* (or *Connection Details*). You will see a **pooled** string (host contains `-pooler`) and a **direct** one. Copy both.
    - `DATABASE_URL` = pooled (app runtime).
    - `DATABASE_URL_UNPOOLED` = direct (migrations; `drizzle-kit` must not go through the pooler).
      Both end with `?sslmode=require`; keep that.
3. **Local `.env`:** `backend/.env` (gitignored):
   ```
   DATABASE_URL=postgresql://...-pooler.../neondb?sslmode=require
   DATABASE_URL_UNPOOLED=postgresql://.../neondb?sslmode=require
   ```
   Using the cloud DB locally is fine for a solo project; no local Postgres needed.
4. **Drizzle (Claude does this):** `npm install -w backend drizzle-orm pg` and `npm install -D -w backend drizzle-kit @types/pg`. `backend/drizzle.config.ts` uses `DATABASE_URL_UNPOOLED`. Schema in `backend/src/db/schema.ts`, client in `backend/src/db/client.ts` (`drizzle(new Pool({ connectionString: process.env.DATABASE_URL }))`).
5. **Migrations:** `npm run db:generate -w backend` (creates SQL in `backend/drizzle/`), `npm run db:migrate -w backend` (applies). Migrations are committed. On Railway, run migrations as a **pre-deploy/release command** (C7) or manually before deploying a schema change.
6. **Test branches (later, optional):** Neon *Branches* → create `ci` branch → copy its connection string into GitHub Actions secrets for Playwright.

**Verify:** `npm run db:migrate -w backend` prints applied migrations; Neon *Tables* shows them.

**Common mistakes:** running `drizzle-kit` through the pooled URL (hangs/fails on advisory locks); forgetting `sslmode=require`; Neon free-tier **auto-suspend** — first request after idle takes ~1 s, that is normal.

## C5. Discord OAuth application

**When:** F7, the auth feature.

1. discord.com/developers/applications → *New Application* → name `Project Drasil` → Create.
2. Left menu **OAuth2**: copy **Client ID**. Click **Reset Secret** → copy the **Client Secret** (shown once).
3. **Redirects** (same page) → *Add Redirect*, one per environment:
    - `http://localhost:3000/api/auth/callback/discord` (local backend)
    - `https://api.<your-domain>/api/auth/callback/discord` (production; add once C9 is done, or add the Railway URL temporarily)
      Save.
4. Scopes are requested by our code (`identify`, optionally `email`). Do **not** enable anything under *Bot* — this is not a bot.
5. Optional: *General Information* → app icon and description (shown on the consent screen).

**Verify:** after F7 is built, `http://localhost:5173` → Login → Discord consent → back on the app, logged in.

**Common mistakes:** redirect URI must match **exactly** (scheme, host, port, path, no trailing slash). "Invalid OAuth2 redirect_uri" means exactly this. Secret leaked/pasted into chat → *Reset Secret* and update env.

## C6. The `.env` layout

**When:** F7.

1. No auth secret to generate: session tokens are random per login and stored hashed.
2. **`backend/.env` (local, gitignored):**
   ```
   PORT=3000
   NODE_ENV=development
   DATABASE_URL=...
   DATABASE_URL_UNPOOLED=...
   BACKEND_ORIGIN=http://localhost:3000
   FRONTEND_ORIGIN=http://localhost:5173
   COOKIE_DOMAIN=
   DISCORD_CLIENT_ID=...
   DISCORD_CLIENT_SECRET=...
   ADMIN_DISCORD_IDS=<your discord user id>
   ```
3. **`frontend/.env` (local):**
   ```
   VITE_API_URL=http://localhost:3000
   VITE_WS_URL=ws://localhost:3000
   ```
   (With the Vite proxy from C3, REST calls can also go to `/api` relative; Colyseus needs the explicit WS URL.)
4. **`.env.example` at root** lists every variable with an empty value and a one-line comment. Keep it updated; it is the checklist for Railway/Vercel.
5. Auth flow (Claude writes it): `GET /api/auth/discord` uses Arctic's `Discord` provider (state + PKCE in short-lived cookies) and redirects to Discord; the callback at `${BACKEND_ORIGIN}/api/auth/callback/discord` exchanges the code, reads `/users/@me` and upserts the user by Discord id.
   Two tables: `users` (Discord id, display name, avatar hash, `banned`, `banReason`) and `sessions` (sha256 of the token, user, expiry; 30-day sliding).
   The raw token lives only in the `drasil_session` cookie (`HttpOnly`, `SameSite=Lax`, `Secure` in production, `Domain` from `COOKIE_DOMAIN` if set).

**Verify:** `npm run dev:backend` prints "listening on 3000"; `curl localhost:3000/health` → `200`.

## C7. Railway (backend)

**When:** F8. Do C4–C6 first.

1. railway.com → sign up with GitHub → *New Project* → *Deploy from GitHub repo* → select `project-drasil`. Grant repo access if asked.
2. The service is created. Open it → **Settings**:
    - **Root Directory:** leave **empty** (repo root). npm workspaces need the root; setting `backend/` here breaks `@drasil/shared`.
    - **Build Command:** leave empty (Railpack runs `npm ci` from the lockfile). If it fails to detect Node, set *Build Command* to `npm ci`.
    - **Start Command:** `npm run start -w backend`
    - **Pre-deploy Command** (if available): `npm run db:migrate -w backend`. If the option is not there, run migrations manually from your machine before deploying schema changes.
    - **Healthcheck Path:** `/health`.
    - **Watch Paths** (optional, avoids redeploys on frontend-only commits): `backend/**`, `shared/**`, `package.json`, `package-lock.json`.
3. **Variables** tab → add everything from `.env.example` with production values:
    - `NODE_ENV=production`, `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`, `ADMIN_DISCORD_IDS`
    - `BACKEND_ORIGIN=https://api.<domain>`, `FRONTEND_ORIGIN=https://app.<domain>`, `COOKIE_DOMAIN=.<domain>` (leading dot). Until the domain exists (C9) use the Railway URL and leave `COOKIE_DOMAIN` empty — login will **not** work cross-site yet, that is expected.
    - Do **not** set `PORT`; Railway injects it.
4. **Networking** → *Generate Domain* (gives `xxx.up.railway.app`, useful for the health check) → later *Custom Domain* → `api.<domain>` → Railway shows a CNAME target; enter it at your DNS (C9).
5. Deploy → *Deployments* → open logs → wait for "listening".

**Verify:** `https://api.<domain>/health` → 200. `wss://api.<domain>` reachable (Colyseus client connects after F8).

**Common mistakes:** root directory set to `backend/` (breaks workspaces); `PORT` hard-coded to 3000 instead of `process.env.PORT`; forgetting `sslmode=require`; migrations never run in production ("relation does not exist").

## C8. Vercel (frontend)

**When:** F8.

1. vercel.com → sign up with GitHub → *Add New… → Project* → import `project-drasil`.
2. **Configure Project:**
    - **Framework Preset:** Vite.
    - **Root Directory:** `frontend`. Keep *"Include source files outside of the Root Directory"* **enabled** (needed for `shared/`). Vercel detects npm workspaces and installs from the repo root.
    - Build Command `npm run build`, Output Directory `dist` (defaults for Vite).
    - If the build fails with "cannot find @drasil/shared": set **Install Command** to `cd .. && npm ci` and **Build Command** to `npm run build -w frontend` as a fallback.
3. **Environment Variables:** `VITE_API_URL=https://api.<domain>`, `VITE_WS_URL=wss://api.<domain>` for *Production*; for *Preview* you can point at the same API.
4. Deploy. Then *Settings → Domains* → add `app.<domain>` → Vercel shows the CNAME (or A) record → enter at DNS (C9). Optionally redirect the bare domain to `app.`.
5. *Settings → Git*: production branch `main`. Every PR gets a preview URL automatically.

**Verify:** `https://app.<domain>` loads; Network tab shows `fetch` to `api.<domain>` with `Cookie` header on authenticated calls.

**Common mistakes:** `VITE_` prefix missing (variable not exposed to the client); root directory left at repo root (Vercel builds nothing).

## C9. Domain, DNS, CORS and cookies

**When:** F8, before the first production login. This is D12; skipping it costs you a day of cookie debugging.

1. **Buy a domain** at any registrar (Cloudflare Registrar, Porkbun, Namecheap, INWX…). If the registrar offers DNS, use it; otherwise point nameservers to Cloudflare (free).
2. **DNS records:**
    - `app` → CNAME → value shown by Vercel (C8 step 4).
    - `api` → CNAME → value shown by Railway (C7 step 4).
    - If using Cloudflare: set both records to **DNS only (grey cloud)**, not proxied, so the platforms can issue TLS and WebSockets aren't interfered with.
3. Wait for both dashboards to show the domain as verified (minutes to an hour). Both issue TLS certificates automatically.
4. **Update env:** Railway `BACKEND_ORIGIN`, `FRONTEND_ORIGIN`, `COOKIE_DOMAIN=.<domain>`; Vercel `VITE_API_URL`, `VITE_WS_URL`. Redeploy both.
5. **Discord:** add `https://api.<domain>/api/auth/callback/discord` to redirects (C5).
6. **CORS (in code, Claude):** Hono `cors({ origin: FRONTEND_ORIGIN, credentials: true })`. Frontend `fetch` with `credentials: 'include'`.

**Verify:** log in on `app.<domain>` → DevTools → Application → Cookies shows the session cookie with `Domain=.<domain>`, `SameSite=Lax`, `Secure`; `GET /api/me` returns your user.

**Common mistakes:** `COOKIE_DOMAIN` without leading dot; testing on `xxx.vercel.app` and wondering why login "worked locally" — see D12; Cloudflare proxy (orange cloud) in front of Railway breaking WebSockets.

## C10. GitHub Actions test gate

**When:** F9, once Vitest and Colyseus tests exist.

`.github/workflows/test.yml`:
```yaml
name: test
on: { pull_request: {} }
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with: { submodules: false }
      - uses: actions/setup-node@v4
        with: { node-version-file: .nvmrc, cache: npm }   # Node 25; if setup-node no longer offers it, pin the next line here and in .nvmrc
      - run: npm ci
      - run: npm run typecheck
      - run: npm test
```
Then GitHub → *Settings → Branches → Branch protection* on `main` → require the `test` check. Playwright is added later with a Neon `ci` branch URL as a repository secret; do not block on it now.

## C11. Digicode font

**When:** first use of the ASCII Wave (D10).

1. Download the TTF/OTF files from the source page (fontmeme.com/fonts/digicode-font). Keep the license text that comes with the archive; if none is included, save the source page's license statement ("Free for commercial use", designer TwoNineFive) as `frontend/public/fonts/DIGICODE-LICENSE.txt` with the URL and date.
2. Convert to woff2 (any one of): `pip install fonttools brotli && pyftsubset "Digicode Regular.ttf" --unicodes="*" --flavor=woff2 --output-file=frontend/public/fonts/Digicode-Regular.woff2`, or an online converter.
3. `@font-face` is already in `tokens.css` (C3). ASCII Wave must `await document.fonts.load('16px Digicode')` before drawing. Claude restricts the wave's character ramp to glyphs the font has (check `fontmeme` glyph view: 56 glyphs, mostly A–Z).
4. Record the license check in `docs/ADR.md`.

---

# Part D — Working with Claude

## D1. Session protocol

- **One feature or one behavior per session.** `/clear` between sessions. State lives in `docs/`, not in chat history.
- **Claude does not read this handbook.** `CLAUDE.md` (auto-loaded by Claude Code) carries every architecture rule Claude needs. This handbook is yours; when a session hits an external-service step, tell Claude "follow runbook C7" and it reads only that section.
- **You bring the old code.** Paste the relevant old file(s) into the prompt or give an absolute path outside the repo. Never add the old repo to this one.
- Every session starts: *"Feature: <…>. Old code: <pasted / path>. Check prerequisites in CLAUDE.md, propose a plan, list every 🛑, then wait."*
- You approve the plan (or edit it). Claude builds `shared` → backend → frontend, tests at the layer from A5, halts at each 🛑 and tells you exactly what to click/paste, then continues.
- End of session: `docs/migration-notes.md` section appended, `docs/progress.md` updated, `divergences.md`/`ADR.md` if applicable, tests green, one commit.
- You review **behavior side by side with the old app** and **the reducer tests**, not every line.
- Parallel sessions are fine only for work that depends on `state.ts` and not on each other (two REST pages; two unrelated behaviors). Two parallel sessions must not both edit the same reducer file.

## D2. Prompt templates

**Foundation F4 (state contract):**
> Foundation F4 step 1. Here are the old Java state classes and the WebSocket message handler: <paste or path>. Derive `shared/src/types/state.ts` from them, JSDoc per field pointing to the Java origin. Stop for my review before writing actions or reducers.

**Foundations F5–F8:**
> Foundation F<n>. Read section C<m> of DRASIL-HANDBOOK.md for the human steps and halt at each 🛑. Plan first.

**Feature (REST/UI):**
> Feature: deckbuilder page, same behavior as the old one, in our architecture. Old code: <paste `Deckbuilder.tsx` and the hooks it uses, or path>. Check prerequisites, plan, wait.

**Behavior (play-and-port):**
> Port `<behavior name>` exactly as the old app does it. Old code: <paste the handler / component / Java method>. Add the action type if needed, the reducer branch, the Vitest case, the menu/hotkey wiring. Show me the reducer test first. Log divergences instead of fixing.

**Bug on the new side:**
> On the new board, `<what you saw>`. Expected (from old app): `<what old does>`. Find the cause in shared/ or the adapter first; do not patch it in a component.

## D3. Log files and templates

**`docs/progress.md`** — checkbox list of F1–F9 and each shipped feature/behavior; perf gate results with dates.

**`docs/migration-notes.md`** — per session:
```md
## <Feature/behavior> — YYYY-MM-DD
### Old code provided (intent only)
- `<old path or "pasted: ClassName">` — what it told us
### Created / changed
- `shared/...` — purpose
### Assets copied verbatim
- `frontend/public/...`
### Divergences logged
- none | see divergences.md #N
```

**`docs/divergences.md`:**
```md
### #N <behavior> — YYYY-MM-DD
- Old: <what the old app does, file:line as provided>
- New: <what we do>
- Kind: suspected old bug — kept | old bug — fixed with approval | intentional redesign
- Approved by human: yes/no
```

**`docs/ADR.md`:**
```md
### ADR-00N: <title>
- Decision: …
- Alternatives considered: … | none — self-justifying
- Why: …
- Date / status: YYYY-MM-DD, accepted
```
Seed with D1–D12 and: Tailwind+Lightswind instead of Emotion; tsx-in-production instead of a build step; `pg` instead of the serverless driver; Arctic + own sessions instead of Better Auth; Digicode license check.

## D4. Review checklist per feature (yours, 5 minutes)

- [ ] Behaves like the old app side by side (or divergence logged and approved).
- [ ] Reducer test exists for every branch you can trigger.
- [ ] No `useStore` in `Card`, no Colyseus import outside `frontend/src/colyseus/`.
- [ ] No new glass on cards; no per-card animation instances.
- [ ] `migration-notes.md`, `progress.md` updated; commit is on `main` or a PR with green tests.

## D5. `CLAUDE.md`

Delivered as a separate file next to this handbook. It is the **only** document Claude reads automatically, so it must stay complete on its own: goals, stack, the twelve decisions in rule form, layout, workflow, logs. Keep it under ~120 lines. When you change a decision here, change it there in the same commit; the handbook explains *why*, `CLAUDE.md` states *what*.

## D6. Before switching the old app off

- [ ] You have clicked through every menu, hotkey and zone of the old app and found nothing missing in the new one.
- [ ] `divergences.md` fully reviewed.
- [ ] Perf gate (D7) passed on the deployed app, desktop and a real phone.
- [ ] Production login, a full two-player game, reconnect after closing a tab, and a ban all verified on `app.<domain>`.
- [ ] PWA installs on one phone and one desktop.
- [ ] Neon backups: note the retention on your plan; export card/deck data once as a sanity copy.