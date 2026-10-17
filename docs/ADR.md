# Architecture Decision Records

### ADR-001: WebSocket auth via explicit session token (not cookie)

- Decision: The client passes the Better Auth session token as `joinOptions.token`; `GameRoom.onAuth` validates it, loads the user and rejects missing or banned users. REST keeps using Better Auth cookies.
- Alternatives considered: Reading the session cookie from the WebSocket upgrade request.
- Why: Cookie delivery on cross-origin WebSocket upgrades depends on browser and domain setup; an explicit token is deterministic, testable with Colyseus test utils and independent of cookie attributes.
- Date / status: 2026-10-17, accepted

### ADR-002: Colyseus as deterministic action relay; GameState is a plain object

- Decision: `GameRoom` holds a plain `GameState` + `seq`. It checks authority only, resolves randomness into the action, assigns `seq`, applies the shared reducer and broadcasts the enriched `ServerAction`. Snapshots on join/reconnect/request. `@colyseus/schema` is used only for room metadata (seats, connection status, names).
- Alternatives considered: Full `GameState` in `@colyseus/schema` with automatic delta sync; client-side optimistic prediction.
- Why: One pure reducer in `shared/` runs identically on server and client, is unit-testable without Colyseus, and keeps the manual-simulator rule (no rules engine) obvious.
- Date / status: 2026-10-17, accepted

### ADR-003: State shape designed once, actions grow per feature

- Decision: `shared/src/types/state.ts` (`GameState`, `PlayerState`, `Zone`, `Card`, `Snapshot`) is human-approved and changes only via ADR; the `Action` union grows freely, one action per ported behavior.
- Alternatives considered: Evolving the state shape feature by feature.
- Why: Every zone slice, selector and reducer depends on the shape; stabilising it up front avoids repeated refactors across all three workspaces.
- Date / status: 2026-10-17, accepted

### ADR-004: Fidelity via play-and-port + divergence log

- Decision: Behavior is ported from old code slices the human provides per feature; any old behavior that looks wrong is reproduced and logged in `docs/divergences.md` (approved: no) until the human decides.
- Alternatives considered: Fixing obvious bugs while porting.
- Why: Goal 1 is 1:1 behavior; silent fixes break player expectations and make fidelity unverifiable.
- Date / status: 2026-10-17, accepted

### ADR-005: One backend process, one port (Hono + Colyseus on one http server)

- Decision: A Node `http` server dispatches requests: Colyseus matchmaking routes (`/matchmake/*`) go to Colyseus, everything else to Hono via `getRequestListener(app.fetch)`. Colyseus' `WebSocketTransport({ server })` owns WebSocket upgrades. Colyseus prepends its own request listener (answering every path, with permissive CORS) during `listen()`; `server.ts` takes that listener over so one dispatcher decides per path, and Colyseus' CORS is restricted to `FRONTEND_ORIGIN` via `matchMaker.controller.getCorsHeaders`.
- Alternatives considered: Two processes/ports; letting both listeners run side by side (double responses, any-origin credentialed CORS on REST).
- Why: One deployable unit on Railway, one `PORT`, one operator; explicit dispatch keeps CORS and routing under our control.
- Date / status: 2026-10-17, accepted

### ADR-006: Translate behavior, rebuild structure

- Decision: Old code is read only for behavior; structure (state, components, stores) is rebuilt to the new architecture. Only static assets are copied verbatim.
- Alternatives considered: Porting old components and modules file by file.
- Why: The old structure is what caused the performance and maintenance problems; behavior is what players depend on.
- Date / status: 2026-10-17, accepted

### ADR-007: Measurable performance budget

- Decision: Budgets in Chrome DevTools at 6× CPU throttle: hover sweep over 50 cards with no Long Task > 50 ms and zero React commits in the `Card` tree; drag ≥ 30 fps; one action re-renders only its zone; idle board ≤ 30 % main thread desktop / ≤ 10 % mobile viewport; adding an indicator causes zero `Card` commits.
- Alternatives considered: none — self-justifying
- Why: Goal 2 (weak hardware) needs pass/fail criteria, designed in from the first component.
- Date / status: 2026-10-17, accepted

### ADR-008: One feature per session workflow

- Decision: Each session ports one feature or behavior: plan → approval → shared → backend → frontend → tests → docs → commit → stop. Steps outside the code are 🛑 human steps.
- Alternatives considered: none — self-justifying
- Why: Goal 3 (one operator) needs small, reviewable, always-green increments.
- Date / status: 2026-10-17, accepted

### ADR-009: Liquid Glass as core atoms; Card never glass; blur desktop-only

- Decision: Panels, menus, dialogs, nav and buttons use Lightswind liquid-glass components wrapped by our atoms (`GlassPanel`, `GlassButton`). Glass tokens `--glass-blur`, `--glass-alpha`, `--glass-border` live in `frontend/src/styles/tokens.css`; a `max-width: 767px` media query sets blur to 0 and panes semi-opaque. `Card` is never glass; at most one glass layer per pixel (a `GlassButton` on a panel uses `nested` and drops its own blur). No runtime performance toggle.
- Alternatives considered: A runtime "performance mode" switch; glass on cards.
- Why: Backdrop blur is the most expensive effect; limiting it by viewport and layer count keeps the budget without user-facing settings.
- Date / status: 2026-10-17, accepted

### ADR-010: ASCII wave background in the Digicode font

- Decision: Background is Lightswind `ascii-wave` (Canvas) in the self-hosted Digicode font, 30 fps cap, paused on `document.hidden` and while dragging, ≤ 0.5× DPR, fixed `pointer-events:none` layer at `z-index:0`.
- Alternatives considered: tsParticles; static image background.
- Why: Keeps the app's identity at a bounded, measurable cost; Canvas avoids DOM churn.
- Date / status: 2026-10-17, accepted

### ADR-011: Animated meteors link as indicator layer; indicators are game state

- Decision: `Indicator { id, fromCardId, toCardId, kind }` lives in `GameState`, set via actions. One `IndicatorLayer` SVG overlay draws Bézier paths between `cardRegistry` elements using an adapted Lightswind `animated-meteors-link`, meteor trail time-boxed ≤ 1.2 s, then static.
- Alternatives considered: react-arrows; per-card arrow components.
- Why: Indicators sync to both players through the reducer, and cards stay unaware of them (zero `Card` commits when adding one).
- Date / status: 2026-10-17, accepted

### ADR-012: Own domain with app./api. subdomains for same-site cookies

- Decision: Frontend on `app.<domain>` (Vercel), backend on `api.<domain>` (Railway); cookies `SameSite=Lax`, `Secure`, `Domain` from `COOKIE_DOMAIN`.
- Alternatives considered: Default `*.vercel.app` / `*.up.railway.app` hosts (cross-site, would need `SameSite=None` and suffer third-party-cookie blocking).
- Why: Same-site subdomains keep Lax cookies working in all browsers.
- Date / status: 2026-10-17, accepted

### ADR-013: Tailwind CSS v4 + Lightswind instead of Emotion / CSS-in-JS

- Decision: Tailwind v4 is the sole styling system; Lightswind components are added source-first via CLI; dynamic card state uses `data-*` attributes + Tailwind variants.
- Alternatives considered: Emotion (old app), CSS modules.
- Why: Zero runtime style cost, no per-render style objects, and Lightswind provides the Liquid Glass look as editable source.
- Date / status: 2026-10-17, accepted

### ADR-014: Backend runs TypeScript directly with `tsx` in production

- Decision: `backend` has no build step and no `dist/`. `dev` runs `tsx watch --env-file-if-exists=.env src/server.ts`, `start` runs `tsx src/server.ts`; Railway starts the same command.
- Alternatives considered: `tsc` build to `dist/` + `node dist/server.js`; bundling with esbuild/tsup.
- Why: One person operates the project; one fewer pipeline stage, no source/dist drift, stack traces point at the `.ts` files. The startup cost of `tsx` is negligible for a long-running server process.
- Date / status: 2026-09-12, accepted

### ADR-015: `pg` driver instead of the Neon serverless driver

- Decision: Drizzle uses `drizzle-orm/node-postgres` with a `pg` `Pool` on `DATABASE_URL` (Neon pooled); `drizzle-kit` uses `DATABASE_URL_UNPOOLED`.
- Alternatives considered: `@neondatabase/serverless` (HTTP/WebSocket driver).
- Why: The backend is a long-running Node process, where a TCP pool is the standard, fastest option; the serverless driver targets edge/short-lived runtimes.
- Date / status: 2026-10-17, accepted

### ADR-016: React Router (library / declarative mode) as router

- Decision: `react-router` 8 in declarative mode (`BrowserRouter`, `Routes`, `Route`, `Navigate`, `Outlet`). The approved plan named v7; v8 is the current release and keeps the same declarative API.
- Alternatives considered: TanStack Router (coherent with TanStack Query but brings codegen); no router.
- Why: Few routes; smallest footprint and no build-time codegen.
- Date / status: 2026-10-17, accepted

### ADR-017: Better Auth schema in our Drizzle schema, with Discord identity fields

- Decision: Better Auth's core tables (`user`, `session`, `account`, `verification`) live in `backend/src/db/schema.ts` with user additional fields `discordId` (unique, nullable), `banned` (default false) and `banReason`, all `input: false`. Discord is requested with scope `identify` only (`disableDefaultScope: true`; the provider's default is identify + email). Because Better Auth requires an email and Discord sends none without the `email` scope, `mapProfileToUser` sets a non-deliverable placeholder `<discordId>@discord.invalid`, and a `databaseHooks.user.create.before` hook derives `discordId` from it.
- Alternatives considered: Requesting the `email` scope; `discordId` with `input: true` via `mapProfileToUser` (clients could then set it through `/update-user`); an `account.create.after` hook (runs inside the user-creation transaction, would need a second write).
- Why: Keeps scope `identify` only, keys bans on the Discord id, and stays within Better Auth's supported extension points.
- Date / status: 2026-10-17, accepted
