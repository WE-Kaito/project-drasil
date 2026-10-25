# Architecture Decision Records

### ADR-001: WebSocket auth via explicit session token (not cookie)

- Decision: The client fetches its session token from `GET /api/auth/token` (cookie-authenticated) and passes it as `joinOptions.token`; `GameRoom.onAuth` hashes it, validates it against our `sessions` table, loads the user and rejects missing or banned users. REST keeps using the `drasil_session` HttpOnly cookie.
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

- Decision: Panels, menus, dialogs, nav and buttons use Lightswind liquid-glass components wrapped by our atoms (`GlassPanel`, `GlassButton`). Glass tokens `--glass-blur`, `--glass-alpha`, `--glass-border` live in `frontend/src/styles/tokens.css`; a `max-width: 767px` media query sets blur to 0 and panes semi-opaque. `Card` is never glass; at most one glass layer per pixel (a `GlassButton` on a panel uses `nested` and drops its own blur; superseded in naming by ADR-021; GlassButton forked in ADR-022). No runtime performance toggle.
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

### ADR-017: Arctic + own sessions instead of Better Auth

- Decision: Discord OAuth2 runs through Arctic's `Discord` provider (authorization code + PKCE, scope `identify`) in `backend/src/http/auth.ts`. Users live in our `users` table keyed by `discordId`; sessions live in our `sessions` table (id = sha256 of a 32-byte random token, 30-day expiry, sliding refresh when less than 15 days remain). The raw token sits only in the `drasil_session` HttpOnly cookie and is handed to the Colyseus client via `GET /api/auth/token`.
- Alternatives considered: Better Auth (tried in 8b81bbf: it requires an email, Discord `identify` returns none, so it needed a placeholder email `<discordId>@discord.invalid` plus a user-create hook deriving `discordId` back from it; superseded); `@hono/oauth-providers` (middleware-shaped, less control over state, cookies and error redirects).
- Why: One provider, identify-only, bans keyed on `discordId`. About 150 owned lines beat a framework that needs workarounds for our identity model.
- Date / status: 2026-10-17, accepted

### ADR-018: Colyseus request listener takeover

- Decision: `backend/src/server.ts` creates one Node `http` server whose request listener dispatches per path. Colyseus prepends its own catch-all request listener (answering every path with permissive CORS) during `listen()`; after `listen()` we remove that listener and keep a reference, routing only `/matchmake/*` to it and everything else to Hono. Colyseus' CORS headers are overridden to allow only `FRONTEND_ORIGIN`.
- Alternatives considered: Separate ports or processes for Hono and Colyseus (rejected by D5: one process, one port).
- Why: Keeps one port without letting Colyseus answer REST paths or reflect arbitrary origins with credentials.
- Date / status: 2026-10-17, accepted

### ADR-019: Presence via broadcast messages, one global PresenceRoom

- Decision: One global Colyseus room `presence` (`backend/src/rooms/PresenceRoom.ts`, `autoDispose = false`, `maxClients = 10000`). Clients `joinOrCreate('presence', { token })` with the session token from `GET /api/auth/token`; static `onAuth` validates it and rejects missing/invalid (401) and banned (403). The room keeps `userId → { displayName, connections }`, so several tabs count as one user. On every join and leave it broadcasts a plain `presence` message with the full list, sorted by displayName (case-insensitive). The frontend adapter writes it into `presenceStore`; the lobby moves the current user to the top. The connection is opened by the protected app shell and closed on logout.
- Alternatives considered: `@colyseus/schema` state (delta sync, but CLAUDE.md reserves schema for room metadata of the GameRoom, and the list is small); per-page rooms (presence would only exist while the lobby is open, and each navigation would reconnect).
- Why: The list is tiny and changes rarely, so resending it whole is cheaper to reason about than schema deltas. One room keeps "who is online" app-wide with one socket per tab.
- Date / status: 2026-10-17, accepted

### ADR-020: Colyseus 0.18 client and room tests without `@colyseus/testing`

- Decision: The browser client is `@colyseus/sdk` 0.18 (the brief named `colyseus.js`, whose last release is 0.16 and does not match server 0.18). Room tests boot the real `Server` with `WebSocketTransport` on a free port and connect with `@colyseus/sdk` (backend devDependency); session validation is mocked with `vi.mock`.
- Alternatives considered: `@colyseus/testing` 0.18.
- Why: `@colyseus/testing` imports `@colyseus/tools`, which on import loads `backend/.env` into the test process via dotenv and pulls in `@pm2/io`. The tests must stay free of real configuration; the hand-rolled boot is about 15 lines.
- Date / status: 2026-10-17, accepted

### ADR-021: Single blurred layer; content surfaces are tint-only

- Decision: `GlassPanel` and `GlassButton` take one prop `blur` (default `true`); `blur={false}` means "no backdrop blur, tint + border only". It replaces `GlassButton`'s `nested`. In the app shell the sticky glass header is the only element with a backdrop blur; everything in the scrolling outlet (home tiles, lobby panel, future pages) uses `blur={false}`. Buttons sitting on a glass pane (header, login panel) also use `blur={false}`.
- Alternatives considered: non-sticky header (gives up the always-visible header); keeping blurred content and accepting two blur layers while scrolling (breaks the one-glass-layer rule and costs GPU on weak hardware).
- Why: Keeps CLAUDE.md's "at most one glass layer over any pixel" under scrolling, with one prop that has one meaning in both atoms. Mobile is unchanged (blur token is 0 there).
- Date / status: 2026-10-17, accepted
- Update 2026-10-17: the header is now static (not sticky), so no glass surface ever scrolls under another one and the rule holds by layout. Tiles (now `GlassPanel` cards inside a `Link`), the lobby panel, the login panel and the header all keep their blur; `blur={false}` remains only for buttons sitting inside a glass pane (header bell and logout, login button). Tint-only content surfaces are no longer used.
- Update 2026-10-18 (sticky page bar): the `PageBar` is sticky (`top-0`). At the top of the page it is a floating pill below the static header; once the page scrolls, the header is off-screen and the bar morphs into a full-bleed 44px strip with the header's look (IntersectionObserver on a zero-height sentinel, CSS transitions). This strip over scrolling content is the one accepted glass overlap: one blurred 44px band, never two bars at once (the header has scrolled away whenever the bar is stuck). Content under it stays unblurred.

### ADR-022: GlassButton is a fork of Lightswind liquid-glass-button

- Decision: `frontend/src/components/atoms/GlassButton.tsx` is our own plain `<button>` carrying the dark values of Lightswind's `glass` recipe verbatim (gradient, saturate, shadow stack, hover gradient/shadow, size presets, both glare spans with their original gradients at full opacity). Structure: the button only translates (lift on hover, push on press); an `aria-hidden` surface span behind the content holds blur, gradient, border, shadow and the glare spans and is the only part that scales. Tokenized: `--glass-blur` and `--glass-border`, plus the `blur` prop from ADR-021. Variants `glass` and `discord`, the latter built like Lightswind's coloured variants. No framer-motion. The CLI file `lightswind/liquid-glass-button.tsx` is deleted; `lucide-react`, imported only by that file, is removed. `GlassPanel` stays a thin wrapper of the Lightswind card (blur token, border token, mobile `--glass-alpha` pane), so `framer-motion` stays for the card.
- Alternatives considered: wrapper with className overrides (tried in 2402447, 7a657d7, dc10541; ended as 60 lines fighting the component and no longer looked like Lightswind); keeping Lightswind's whole-button scale (Chrome renders the label from a 1x raster during the animation: blurry text).
- Why: Faithful Lightswind look with crisp text and a short, readable class list we own.
- Date / status: 2026-10-17, accepted; **superseded 2026-10-17** — fork reverted to the vanilla component (`GlassButton` is a thin wrapper again: blur token, `blur` prop, 44px touch target below `sm`); the hard look came from the fork's restructuring on a flat background, the hover text softening is accepted

### ADR-023: ASCII wave background in Digicode

- Decision: `frontend/src/components/organisms/AsciiWaveBackground.tsx`, mounted once in `main.tsx` outside the router (every page, including `/login`). It re-implements the algorithm of Lightswind's `ascii-wave` (standing-wave column heights with breath and flicker, vertical flow, top fade, glitch dropouts) on one fixed, full-viewport, `pointer-events-none`, `aria-hidden` canvas at `z-0`; app content sits in a `relative z-10` wrapper. Instead of a density ramp, every cell holds a glyph picked from the font's 52 glyphs (`DIGICODE_GLYPHS`, from the cmap) with a seeded PRNG, and 2 % of cells get a new glyph per frame; the wave drives only the alpha (mint `rgb(120 255 180)`, alpha ≤ 0.3 at the crest). Glyphs are pre-rendered into an atlas, so a frame is only `drawImage` calls. Perf rules: `document.fonts.load('16px Digicode')` before the first frame and nothing drawn if it fails (no system-font fallback); 30 fps cap via rAF timestamps; paused while `document.hidden` or `hoverStore.dragging`; canvas at `min(DPR, 1) × 0.5`, scaled by CSS; debounced window resize; one static frame under `prefers-reduced-motion`. No React state per frame. `hoverStore` is a minimal external store (`useSyncExternalStore`-compatible), not Zustand. Font: `public/fonts/Digicode-Regular.ttf` (6 KB, TTF, no woff2 conversion). License check: the download's text file ends with "Free for your creation", and the fontmeme.com listing (designer TwoNineFive) offers it as free; recorded in `public/fonts/DIGICODE-LICENSE.txt`.
- Alternatives considered: Lightswind `ascii-wave` as-is (no props for font, character set, fps or DPR; imports `next-themes`; draws with a density ramp at full DPR, uncapped; added via CLI, read, then deleted unused); CSS/SVG background (no per-cell animation at this cell count without heavy DOM).
- Why: Gives the Digicode look on every page while staying within the weak-hardware budget: one canvas, capped frame rate, quarter-pixel-count rendering, and pausing whenever the user cannot see it or is dragging.
- Date / status: 2026-10-17, accepted
- Update 2026-10-17 (colour + backdrop): glyphs are ghostwhite `#F8F8FF` with a faint pastel shimmer towards baby blue `#BFE3FF` / baby pink `#FFD6E7` (tint weight ≤ 0.35), chosen per cell by a slow two-sine field over (x, y, time); the atlas holds one row per tint level (pink 0.35, pink 0.175, white, blue 0.175, blue 0.35), so a frame is still only `drawImage` calls; the wave drives alpha only (crest ≤ 0.3). Behind the canvas sits the aurora image as a fixed `body::before` at `-z-10` (pure CSS; chosen over `background-attachment: fixed`, which iOS ignores).

### ADR-024: `--glass-tint` replaces `--glass-alpha`

- Decision: `tokens.css` drops `--glass-alpha` for a colour token `--glass-tint`: `transparent` on desktop, `rgb(8 58 84 / 0.55)` (deep teal from the aurora palette) below 768px, where blur is 0. `GlassPanel` sets it as `background-color` under the vanilla Lightswind gradient (`background-image`) on all breakpoints, so desktop renders exactly like the vanilla card. Buttons get no tint (vanilla gradient, blur token only).
- Alternatives considered: the previous neutral `rgb(64 64 64 / 0.85)` background below `md` (replaced the gradient and turned panes grey on the teal backdrop); a `before:` tint layer (an extra layer for the same result).
- Why: Mobile panes stay readable without blur and keep the aurora colour family instead of going grey.
- Date / status: 2026-10-17, accepted. Supersedes the `--glass-alpha` token in ADR-009; CLAUDE.md's token list still names `--glass-alpha` until the human updates it.

### ADR-025: Process never dies on a lost DB connection

- Decision: `backend/src/db/client.ts` creates the `pg` pool with `idleTimeoutMillis: 30_000`, `keepAlive: true`, `max: 10` and registers a pool `'error'` listener that logs and lets the pool recycle the client. Hono gets `onError` (log, `500 { error: 'internal' }`) and `notFound` (`404 { error: 'not_found' }`). `backend/src/process.ts` `installProcessGuards()`, called in `server.ts`, logs `unhandledRejection` and keeps running, and logs `uncaughtException` then exits 1 after 100 ms so the platform restarts a possibly corrupt process.
- Alternatives considered: rely on Railway restarts only (rejected: every restart drops all in-memory rooms); disable Neon auto-suspend (paid plan, and the pool must survive dropped connections anyway).
- Why: Neon's free tier suspends after about 5 minutes idle and closes pooled connections; `pg.Pool` emits `'error'` for the idle client, and without a listener Node exits ("Connection terminated unexpectedly"). A lost idle connection is routine and must never take live rooms down.
- Date / status: 2026-10-17, accepted

### ADR-026: App display name and sprite avatar instead of Discord profile

- Decision: `users.display_name` is set from Discord (`global_name ?? username`) on first login only and is user-editable afterwards via `PATCH /api/me` (2–24 characters after trimming and collapsing whitespace, `normalizeDisplayName` in shared); later logins refresh only `username`, `discord_avatar` and `last_login_at`. Avatars are the old app's sprite set, listed in `shared/src/data/avatars.ts` (`AVATARS`: `{ id, artist }`, same order, no display name; UI labels use the id) and served from `frontend/public/avatars/<id>.png`; the id is a kebab-case slug of the old avatar name. `users.avatar_id` is `NOT NULL DEFAULT 'pteromon'`: every new user starts with `DEFAULT_AVATAR_ID = 'pteromon'` (set explicitly on insert, migration `0002_default_avatar` backfills existing rows), so there is no placeholder and no null fallback; `PATCH /api/me` rejects `avatarId: null`. The `Avatar` atom renders the sprite uncropped (no rounding, frame or background, `object-contain`), because the sprites are mostly not square. The Discord avatar hash column is renamed to `discord_avatar` and kept but not exposed. A rename is pushed to the presence room with `matchMaker.remoteRoomCall(roomId, 'updateDisplayName', …)` (Colyseus 0.18, works across processes); failures are logged, never fail the request.
- Alternatives considered: keep syncing the Discord name on every login (rejected: users want an app identity); store the avatar as the legacy file name (rejected: slugs are stable ids independent of file naming); `matchMaker.getLocalRoomById` (works only in one process).
- Why: Matches the old app's profile behavior (own name, sprite avatars) with Discord kept purely as identity.
- Date / status: 2026-10-18, accepted

### ADR-027: Card data pipeline

- Decision: the backend mirrors the upstream English card list (`PreparedDigimonCardsENG.json`, TakaOtaku/Digimon-Card-App). `syncCards` fetches it with a 30 s `AbortController` timeout, hashes the raw body (sha256 = `card_sync.source_hash`) and, when the hash is unchanged, only refreshes `card_sync.fetched_at`. Otherwise every entry goes through `mapUpstreamCard` (the old backend's field rules; entries without id or English name, or category placeholders, are not cards; a malformed value throws and that one card is logged and skipped), then all cards are upserted in one transaction in batches of 500 (`onConflictDoUpdate`) together with the `card_sync` row; rows are never deleted. Afterwards an immutable in-memory snapshot (`cardStore.ts`) replaces the previous one: cards sorted by unique number, a `Map` by number, the JSON body serialized once and its sha256 as the strong ETag. Boot (after `listen`, non-blocking): load cards from the DB into the store, sync if `fetched_at` is missing or ≥ 24 h old, then re-check that rule hourly (`setInterval(...).unref()`, every promise caught). `GET /api/cards` (session required) answers 503 `{ error: 'cards_unavailable' }` while the store is empty, else the cached body with `ETag`, `Cache-Control: private, max-age=3600`, 304 on `If-None-Match` (weak or strong match), gzip/deflate via Hono `compress()` (global `CompressionStream`, no polyfill; it weakens the ETag to `W/`). The frontend fetches once per session (`staleTime: Infinity`) and builds a lookup index in `select`.
- Alternatives considered: static JSON in the repo (rejected: new sets release monthly and would need a deploy each time); fetching upstream from the client (rejected: CORS, a 15 MB raw body per user, no fallback when upstream is down); the old delete-all + save-all refresh on a boot-relative schedule (rejected: a failed or partial upstream body wipes the card table).
- Why: Upstream outages or bad entries can never empty or corrupt the card list, unchanged upstream costs one hash, and requests are served from memory without a DB round trip. Measured on the 2026-10-18 upstream: 8810 entries, 8808 cards, 9.56 MB JSON, 0.54 MB gzipped.
- Date / status: 2026-10-18, accepted

### ADR-028: Starter decks as a code registry in shared/

- Decision: the four starter decks live in `shared/src/data/starterDecks.ts` (`STARTER_DECKS`, compact `{ card, count }` lists that expand to exactly the old card order, sleeve ids, cover image code). They are not copied into per-user deck rows; the `/decks` starter view renders them directly.
- Alternatives considered: the old behavior of inserting four deck rows per new user (rejected: duplicated data per user, edits to the starters never reach existing users, and it needs the deck table first).
- Why: One source of truth that both frontend and backend can read, reviewable in code, and testable (50 + 4 cards, sleeve ids exist).
- Date / status: 2026-10-18, accepted. How a user turns a starter into an own deck is decided with the deck editor.

### ADR-029: Sleeves and card assets served from public/ by slug id

- Decision: sleeve images are copied verbatim to `frontend/public/sleeves/main/<id>.<ext>` and `frontend/public/sleeves/egg/<id>.<ext>`, where `id` is the kebab slug of the old display name; `shared/src/data/sleeves.ts` lists `{ id, name, artist, ext }` in the old order. Decks reference sleeves by id; an unknown id shows the default sleeve, a failing image shows the card back (old `getSleeve` / `handleImageError`). Card backs, Hackmon and the token image live in `public/cards/`, deck panel fonts in `public/fonts/`. Card images stay on the upstream image host (`https://web-garage.takaotaku.de/<code>.webp`).
- Alternatives considered: Vite-imported assets as in the old app (rejected: hashed URLs make ids unusable as data, and a sleeve list in shared could not reference them); storing file names as ids (rejected: the old names are inconsistent and include the egg sleeve "Negamon" stored under main/).
- Why: Stable ids that the backend can validate (`isSleeveId`) without knowing files, and plain cacheable URLs.
- Date / status: 2026-10-18, accepted

### ADR-030: Deck view: selection store outside React, token cache, mobile details dialog

- Decision: hovered and selected card ids live in `frontend/src/state/cardSelectionStore.ts`, an external store like `hoverStore`; stack cards call `setHovered`/`setSelected` from `onMouseEnter`/`onMouseLeave`/`onClick` and never subscribe, only `CardDetailsPanel` (desktop) and `CardDetailsDialog` (below 768px) read it with `useSyncExternalStore`. Effect text is tokenized by the pure `tokenizeEffect` in `shared/src/effects/` (old highlighter rules incl. its quirks) and cached per unique card number and field in `features/cards/effectTokens.ts` for the session, so repeated hovers never re-tokenize. Below `md` the details column is replaced by `GlassDialog`, a native `<dialog>` (`showModal`) around a `GlassPanel` with an unblurred `bg-black/50` backdrop. Lightswind `liquid-glass-dialog` was added via CLI, read and deleted with its side effects: it stacks a `backdrop-blur-md` backdrop under a `backdrop-blur-2xl` panel (two glass layers), sets `document.body.style.overflow` and has no focus trap. Keyword and header tooltips use Floating UI (ADR-031).
- Alternatives considered: the old global Zustand hover/selected state read by every card and highlighter (rejected: every hover re-rendered the page); tokenizing during render (rejected: repeated work on every hover); the Lightswind dialog (rejected, above).
- Why: Hover changes re-render only the details panel, never the stacks; the dialog keeps one glass layer and gets focus trap, Escape and inert background from the platform.
- Date / status: 2026-10-18, accepted

### ADR-031: Floating UI for tooltips/popovers

- Decision: tooltips are `frontend/src/components/molecules/Tooltip.tsx` on `@floating-ui/react` (frontend dependency): `useFloating` with `placement: 'top'`, `offset(8)`, `flip`, `shift`, `arrow` and `autoUpdate`; interactions `useHover` (80ms open/close delay, `safePolygon` so the pointer can reach links in the bubble), `useFocus`, `useClick` only on `(hover: none)` screens, `useDismiss` (Escape, outside press), `useRole('tooltip')` for `role="tooltip"` and `aria-describedby`; rendered in `FloatingPortal` at `document.body`, or inside the enclosing modal `<dialog>` (the rest of the page is inert under `showModal`). Open state is local to each tooltip. Later popovers use the same library.
- Alternatives considered: CSS-only tooltips (rejected: bubbles are clipped by scroll containers such as the details column, no flip); Lightswind `tooltip` / `popover` / `hover-card` (checked in the catalog: all depend on framer-motion, no collision handling).
- Why: Correct placement in scroll containers and dialogs, accessible semantics and touch support from a small, headless library instead of hand-written positioning.
- Date / status: 2026-10-18, accepted

### ADR-032: Card details split frame: one masked glass element plus a stroke-only SVG

- Decision: the 5px glass frame of the desktop card details split column (outer ring with 5% rounded corners plus the separator line, joined by concave fillets) is ONE absolutely positioned glass element (`backdrop-blur-[var(--glass-blur)]`, `saturate-[var(--glass-saturate)]`, `--glass-gradient` over a stronger `rgba(87,171,255,0.22)` tint) restricted to the band by `mask-image`/`-webkit-mask-image`: a data-URI SVG with one even-odd path (outer rounded rect minus the image and details holes, each rounded on all four corners). A sibling inline SVG strokes the same outlines 1px in `--glass-border`. The pure `frameGeometry(w, h, split)` builds both; a `ResizeObserver` and the separator drag write mask and path `d` to the DOM via refs, so dragging causes no React render until pointer up.
- Alternatives considered: two glass panels (image and details) with a gap as the separator (rejected: two blur layers and no shared band, the gap is not glass); a CSS border on the column plus a separate divider element (rejected: no smooth junction between divider and frame, corners of the divider cannot flow into the ring).
- Why: keeps one glass layer per pixel, one continuous band with smooth fillets, and constant cost per drag frame (one mask string + one path update).
- Date / status: 2026-10-19, superseded by ADR-033 (same day)

### ADR-033: Card details split as one GlassWindow with two panes (supersedes ADR-032)

- Decision: the desktop card details column is ONE title-less `GlassWindow` (frame with `--glass-gradient-window`, 1px inner light edge) with `client={false}`: its content area is transparent and holds two `GlassWindowPane`s (the window's unblurred dark client tint) for the image on top and the details below, separated by a 6px gap through which the frame shows. The gap is the draggable separator, so image and details read as one connected window split by a frame band. The drag writes only `--split` on the column root (flex basis of the image pane); no masked frame, no SVG strokes, no geometry code. `GlassWindow` renders its title bar only when `title` or `controls` is given, otherwise its frame is 6px on all sides. Window frames use the new `--glass-gradient-window` token (greyer, ~15% darker than `--glass-gradient`); other glass surfaces keep their tokens.
- Alternatives considered: keep the masked single frame of ADR-032 (replaced by the deck window's look on human request); two separate windows with a gap (tried, rejected by the human: image and details no longer looked connected).
- Why: one consistent window language for the deck view while keeping the connected upper/lower look the human liked; a single frame is the only glass layer; a drag frame costs one custom-property write.
- Date / status: 2026-10-20, accepted

### ADR-034: Deck statistics stored on the deck, computed server-side; /decks is card-free

- Decision: every deck row carries `statistics jsonb` (`DeckStatistics`: main/egg sizes, Digimon/Tamer/Option counts, Digimon per level 3..7, colour counts), computed by the shared `deckStatistics` against the backend's card store on every `POST`/`PUT` (503 while no card set is loaded, so no deck is stored with wrong numbers). The card index used for it is built once per card-store ETag (`backend/src/cards/cardIndex.ts`), which also caches the starter deck DTOs for `GET /api/decks/starters`. Rows from before migration 0005 (`{}`) are computed on read. The deck panel renders only from ids (ready chip) and `statistics`; `/decks` never loads the card list.
- Alternatives considered: keep resolving in the browser (rejected: `/decks` pulled the multi-MB card list just for counts, slow on weak hardware); compute statistics on every `GET` (rejected: repeats the work per request; the stored value is enough and refreshed with each save); store statistics computed by the client (rejected: untrusted and divergent across client versions).
- Why: the deck list is the most visited page; it now needs two small JSON requests. Statistics are derived data and only change when the deck or the card list changes.
- Date / status: 2026-10-20, accepted

### ADR-035: Deck editor state page-local; search index single-pass

- Decision: the deck being edited lives in a module Zustand store (`state/deckEditorStore.ts`) that the editor fills on mount (`startNew(draft)` / `load(deck)`) and resets on unmount; it holds ids only and applies the shared rules (`addCard`, `removeFromDeck`). The search index (`buildSearchIndex`: upper-case name/number/illustrator, one U+0000-joined upper-case blob of the 14 effect fields, trait and digivolve-cost sets, alt flag) is derived from the same cached `/api/cards` array via a second `useQuery` `select`, memoised in a `WeakMap` keyed by that array, so it is built once per fetched list, lazily on the first editor mount, and dropped with the array after a refetch. `filterCards` runs all filters in one loop (plus the old consecutive-duplicate drop); the result list uses one delegated listener set and `content-visibility: auto` per tile.
- Alternatives considered: build the search index inside `useCards`' `select` (rejected: TanStack memoises `select` per observer, so every page using `useCards` would rebuild it, also outside the editor); chained `Array.filter` per field like the old code (rejected: up to 17 passes over ~5000 cards per keystroke); global persistent editor store (rejected: state from one deck would leak into the next).
- Why: one index build per session, one pass per filter change, no state leaks between decks.
- Date / status: 2026-10-20, accepted

### ADR-036: GameState contract (`shared/src/types/state.ts`) approved; reducer shape

- Decision: the board is the plain `GameState` of `state.ts` (human-approved). Deviations from the legacy board, recorded here: one `battleArea` of auto-arranged stacks instead of `Digi1..21` (no tamer slots, no field offset; #36); appmon / link cards on `Stack.linked` instead of `Link1..16`; suspension on the stack, not the top card (legacy tilt moves are replayed per card, #37); card instances reference the catalog by id (`cardId`) instead of carrying a copy; effect / target highlights are shared state (`highlights`, one per kind like the old single ids); memory is one gauge from seat 0's perspective (`setMemory` takes the acting seat's value); no chat or log in the state; the suspended visual is the 30° rotation of the old board without a pulse. Actions (`shared/src/types/actions.ts`) carry `seat`; `applyAction(state, action, ctx)` returns `{ state, rejected? }` (rejected = same state reference); `ctx.catalog` / `ctx.tokenCatalog` are passed in. Stack ids are derived deterministically (`s-<founding uid>`, suffixed when taken), so no action needs a stack id from the server. Phase automations are not dispatched by the reducer: `suggestedAutomation(next, action, prev)` + `automationDelayMs(action)` let the adapter schedule them.
- Alternatives considered: keep `Digi1..21` / `Link1..16` (rejected: fixed slots, field offsets and tamer reversal); per-card tilt (rejected: only the top card was ever tiltable); a server-chosen stack id on every move (rejected: more fields, same determinism); automations inside the reducer (rejected: they are timed on the client, 920ms after a draw); `suggestedAutomation(state, action)` without the previous state (rejected: "left the breeding area" cannot be told from the result alone).
- Why: pure, deterministic, structurally shared transitions that both clients and the room compute identically; per-zone store slices only change for the zones an action touched.
- Date / status: 2026-10-20, accepted (state.ts approved by the human; reducer shape by the orchestrator)
- Notes: `moveStack.sliceIndex` keeps the legacy `stackSliceIndex` meaning (the card at that index and everything under it, `cards[0..sliceIndex]`). The state's `Stack` is exported as `BoardStack` from `@drasil/shared` because the deck view already exports a `Stack`; the reducer's `resolveCard` is exported as `resolveGameCard` for the same reason.

### ADR-037: Local relay for the test board; game timers in the relay; precomputed top-card info

- Decision: `/test` runs on `frontend/src/colyseus/localRelay.ts`, a browser-side stand-in for `GameRoom` that imports no Colyseus and implements the interface the real adapter will expose (`GameRelay`: `start`, `sendAction`, `decideMulligan`, `onAction`, `getSnapshot`, `stop`). It checks authority (local seat only), resolves randomness into the action (uids via `crypto.randomUUID`, Fisher–Yates orders from `crypto.getRandomValues`), applies the shared reducer, drops rejected actions with `console.debug`, assigns `seq` and broadcasts `ServerAction`s. Clients send `ClientAction`s (actions without the server-resolved fields). Every game timer lives in the relay (keyed, cancellable): phase automations from `suggestedAutomation` + `automationDelayMs` (920 ms after a draw), indicator clear after 3.5 s, highlight clear after 2.6 s (effect) / 3.5 s (target), and the solo opponent on seat 1 (#39, test-mode only: when seat 0 passes, seat 1 runs UNSUSPEND → MAIN and passes back, leaving 3 memory on seat 0's side if it still had memory ≥ 0; multiplayer has a real seat 1 and no solo logic). `decideMulligan` exists because a "no" changes no state. The board store (`state/gameStore.ts`) re-runs the reducer on each `ServerAction` (like a remote client) and writes only the per-zone slices whose reference changed; a stack's badges (`state/topCardInfo.ts`: DP incl. linkDP + plusDp, sec. attack, level, ACE, keywords, colours, markers) are computed in that write path and cached per stack object. The log is derived client-side by the pure `describeAction` (legacy chat strings). `features/game/useGameRelay.ts` is the only module that touches the relay.
- Alternatives considered: run the real Colyseus room locally (rejected: needs the backend and auth for a single-player board); timers in components (rejected: unmount / remount would drop or double them, and the room will own them in multiplayer); badges computed in the card component (rejected: per-render work and a store subscription per card); the relay writing the store directly (rejected: the client path must be the same as with a remote room).
- Why: the board is built and tested against the exact contract multiplayer will use; one place owns time and randomness; hover and indicators never cause card work.
- Date / status: 2026-10-20, proposed (orchestrator)

### ADR-038: dnd-kit zone model for the board

- Decision: one `DndContext` on the board. Sensors: a pointer sensor for mouse / pen (6 px distance) and dnd-kit's `TouchSensor` (150 ms hold, 6 px tolerance), so swipes keep scrolling the hand and the battle row. Draggables: every board card (`card:<uid>`), plus a stack handle per stack card above the bottom one (`stack` source with the legacy `sliceIndex`, i.e. `cards[0..i]`), visible on hover or always in stack-drag mode (legacy DragToggleButton). Droppables (`dropModel.ts` `DropTarget`): battle area (new stack at the pointer index), per stack onto / under (strip below) / link (right edge, refuses non-appmon with a red hint), breeding, hand (insert index), deck top / bottom, egg deck top / bottom, trash, reveal, security (opens the legacy Face Up / Face Down × Top / Bot buttons). Collision: `pointerWithin`, the smallest rect wins (edge zones beat the stack, the stack beats the area). Stack slices are accepted by the field, the breeding area and the trash only (legacy accept lists). The drop becomes an action in the pure `dropToAction`; indexes are measured from the DOM at drop time. One `DragOverlay` renders an unregistered `GameCard` clone. Drag start sets `hoverStore.dragging` (pauses the wave). A long press (500 ms) that already became a touch drag cancels it with Escape (dnd-kit's own cancel key) and opens the context menu.
- Alternatives considered: `@dnd-kit/react` 0.x (rejected: pre-1.0 API); react-dnd as in legacy (rejected: second drag system, brief says dnd-kit only); a droppable per card (rejected: hundreds of droppables re-rendering on every `over` change); drop position from droppable placeholders between stacks (rejected: extra droppables; the pointer x is enough).
- Why: few, cheap droppables; drags re-render only the zone components, not the cards; the zone → action mapping is unit-tested without a browser.
- Note 2026-10-25 (human): touch activation is a 12 px move (`TouchSensor` `{ distance: 12 }`, `TOUCH_DRAG_DISTANCE` in `BoardDnd.tsx`) instead of the 150 ms hold (`{ delay: 150, tolerance: 6 }`). The hold made every long press a drag after 150 ms (the long press then cancelled it with a synthetic Escape), so the menu press and the drag fought. The `MousePenSensor` never sees touch pointers (its activator rejects `pointerType === 'touch'`), so the TouchSensor was the only touch path. A still finger now never drags; `useContextMenu`'s 8 px move tolerance drops the long press before the drag threshold. While a drag runs no context menu opens (`useContextMenu(resolve, suppressed)` with `hoverStore.dragging`; `useDndMonitor` `onDragStart` cancels a pending long press). Mouse / pen unchanged (6 px). Alternatives: delay + distance together (dnd-kit 6.3 starts on whichever constraint comes first, so a hold would still drag); a longer delay (rejected: a slow long press would still turn into a drag).
- Date / status: 2026-10-20, proposed (orchestrator)

### ADR-039: Security animation as the legacy APNG — no Lottie

- Decision: the security animation is the legacy APNG `my-security-apng.png`, copied verbatim to `frontend/public/animations/` and rendered as one decorative `<img>` over the top face-down security card (`features/game/zones/SecurityAnimation.tsx`), exactly what the legacy `PlayerSecurityStack` showed. No Lottie player, no JSON. Supersedes the first version of this ADR (lottie_light + `mySecurity.json`).
- Alternatives considered: lottie_light with `mySecurity.json` (rejected by the human: the legacy component never rendered the JSON; one dependency less); a CSS re-creation (rejected: not a faithful port).
- Why: the legacy asset as it was, no runtime dependency. Trade-off: an APNG cannot be paused while the tab is hidden; browsers throttle hidden tabs anyway.
- Date / status: 2026-10-21, accepted (human decision #49 via orchestrator)

### ADR-040: Board halves from one `PlayerHalf`; card size steps by viewport height

- Decision: the board is two halves built by one component (`features/game/PlayerHalf.tsx`, `mirrored` renders the other seat both ways mirrored with read-only zones from `zones/OpponentZones.tsx`) and the control row between them. A half is a 4-track grid (side | 3fr | 8fr | side, the human's 13 columns) with an upper fr row (minimum 1.4h + 58 px: ½-card reveal + trash + tools) and a bottom row of exactly one card (+ 14 px). Height budget: 2 halves + control row = 4.8h + 208 px against 100dvh − 72 px (game shell: no app header, only the pinned page bar), which gives the height media queries in `game.css` (each step only shrinks: 90/126 below 954 px, 80/112 below 887, 70/98 below 820, 61/85 below 753). From md the page `main` has the viewport height, so content never stretches the page. Board routes use `AppShell variant="game"`; presence lives in the parent `SessionLayout`, so switching shells keeps one connection.
- Alternatives considered: two copies of the half (rejected: human brief, double maintenance); zoom / transform scaling (rejected: approved "no zoom logic"); container queries on the board (rejected for now: the card size is used by many fixed geometries; one variable set per breakpoint keeps them consistent).
- Why: both halves are always fully visible on the three reference desktops and on phones, with pixel-exact fixed card sizes.
- Revision 2026-10-25 (human): the desktop tiers are the table sizes × 0.9 (7:10 kept): 90×126 from 1000 px width, 81×113 from 768 px width at ≤ 953 px height, 63×88 from 768 px width at ≤ 819 px height; phone and compact sizes unchanged; the height thresholds stay (the smaller cards fit with slack).
- Date / status: 2026-10-21, accepted (human revision 5 via orchestrator)

### ADR-041: Compact landscape mode

- Decision: below 450 px viewport height (550 px from revision 2026-10-25, 600 px from revision 3; `@custom-variant compact`, `COMPACT_QUERY` in `state/compact.ts`; target iPhone SE landscape 667×375) the same board components switch to a compact arrangement, mostly CSS (`compact:` classes), with React branching only where behaviour changes (`useCompact`: collapsible page bar, peek sheet). The pinned page bar hides above the viewport behind a 16 px handle (tap / swipe down shows it, tap elsewhere / swipe up hides it). The opponent half is the full mirrored `PlayerHalf` (all zones, normal card size) seen as the far side of a table: a wrapper with `perspective: 900px` reserves the projected height, the half keeps its natural layout height (299 px) and is tilted back around its bottom edge with `rotateX(51deg)`, `backface-visibility: hidden`, `will-change: transform` (own compositor layer), plus a slight dark gradient on the far edge. 51° is the smallest angle whose projection stays ≤ 170 px (50° gives 170.3). The control row is 30 px (memory hexagons 28 px, compact phase). The own half stays flat: left column (avatar + breeding), battle area, right column (reveal + trash), the bottom row as a peek sheet (45 px visible; expands over the battle area on tap / swipe up / a card drag out of it, collapses on tap outside / swipe down / drop). Own cards stay 61×85. Measured at 667×375: opponent 166.7 px projected (167 reserved), control row 30, own half 162 (battle 113, peek 45), no page scroll. Portrait phones (< md) keep the flat opponent half: at 390×844 both halves (299 + 299 px) already fit without scroll and the fixed own rows could not use the ~110 px a tilt would free, while the 61 px opponent cards would only get harder to read. Desktop stays flat.
- Alternatives considered: a flat counter strip for the opponent (first version, rejected by the human: the opponent's board must stay readable as a board); scaling the whole board (rejected: the approved "no zoom logic", own cards must keep their touch size); a second compact board component (rejected: double maintenance); trash inside the sheet (rejected: the expanded sheet would cover drops from the battle area; it stays in the right column, which the sheet does not span).
- Why the opponent may be transformed: its half is read-only in test mode (no drags, drops, menus). The card registry and dnd-kit measure transformed boxes (the projected bounding rect), so hit-testing on the opponent half under perspective is approximate; that is acceptable because drops there will only create indicators (attack / effect arrows), never move cards. The own half — where all real drops happen — is never transformed, so its geometry stays exact.
- Revision 2026-10-25 (human): break at 550 px. The own field is tilted too (bottom row flat, permanently a 45 px peek, no expansion): both fields tilt back about their bottom edges by one shared angle (perspective origin on the pivot edge, `perspective: 900px`). The angle is solved at runtime (`useTableTilt`, ResizeObserver on the wrappers, bisection on h·cos θ·p / (p + h·sin θ)) so both projected heights fill the free height at any compact viewport; fixed CSS steps were rejected because the free height varies from 375 to 549 px and would leave gaps, and a fixed angle with a growing field blows up near the top of the range.
- Revision 2026-10-25 (human, 2): no control row in compact mode. The memory bar is a flat vertical column in the board's left side column (`--table-side` 30 px; cells compress with the column height, a size container; order turned so the own 10 … 1 sit at the bottom, 0 in the middle, the opponent's 1 … 10 at the top), the phase button a flat vertical button (vertical-rl text) centred in the right side column, UNSUSPEND ALL vertical and absolutely anchored right above it (the phase button never moves when it appears). The two fields are one continuous plane: the opponent half is laid out directly above the own field (`--plane-gap` 4 px) and both carry the same `transform: perspective(900px) rotateX(--table-tilt)` with the transform origin on the same point (the own field's bottom edge; on the opponent half `50% calc(100% + own field + gap)`), so the opponent starts at exactly the width the own field ends with and keeps narrowing. Per-element `perspective()` with a shared origin instead of one `perspective` ancestor: the two parts live in different subtrees (the own half is `display: contents`), and a shared eye point gives the identical projection without `preserve-3d` chains. `useTableTilt` solves one angle for the whole plane (h = pivot height above the board top, plane = opponent + gap + own field; ≈ 33° at 667×375, ≈ 29° at 844×390, ≈ 4° at 1024×520 where the plane almost fits flat once the row is gone). Alternatives: a `perspective` ancestor with `transform-style: preserve-3d` through the half wrappers (rejected: fragile, any overflow / filter on an intermediate flattens it); keeping a thin row for UNSUSPEND ALL (rejected by the human).
- Revision 2026-10-25 (human, 3): break at 600 px (`max-height: 599px`). No bottom row: each field (`Field` in `PlayerHalf.tsx`, `display: contents` outside compact so desktop / portrait keep their grids) is a compact grid of breeding over a half-size egg deck | battle | full-height security column | avatar, trash, deck column (the opponent's mirrored both ways); side-column cards are half the stepped card size via a `.half-cards` scope that rebinds `--card-w` / `--card-h` (no inline styles). The fields — side columns and egg deck included — stay ONE tilted plane: they are table content and tilting them keeps the plane continuous and the transforms on two elements only; flat side columns would need their own boxes outside the plane and break the trapezoid. The hands stay flat: they are held, not lying on the table, they need exact touch geometry, and a transformed hand would put its cards' hit boxes off their visible shape. The hand is an absolute, flat arch over the battle area's span (own: rising from the bottom edge, centre highest; opponent: hanging from the top edge), cards placed by `data-arc` steps (−10 … 10) mapped to `--u` in game.css; the cell is `pointer-events: none` and the hand drop target counts only near its cards, so the battle area underneath keeps its drops. The tilt solver gained a floor: below 20° (upper end of the range, where the plane would lie almost flat) the tilt holds and both fields grow (`solveTable`, P = A·p / (p·cos θ − A·sin θ)), so the table look and the full height are kept at every compact size (≈ 27° at 667×375, 20° with grown fields from ≈ 430 px height). Alternatives: the hand inside the tilted plane (rejected: the human wants it flat and rising; hit boxes under perspective); the hand as a flat bottom row again (rejected by the human); per-card CSS variables via inline `style` (rejected: no inline style objects on cards); `sibling-index()` (rejected: not in iOS Safari); a fixed flat layout at the upper end of the range (rejected: inconsistent look, wasted height).
- Revision 2026-10-25 (human, 4): one right column as wide as the breeding column (`--col-w`) instead of two: the security cards turned sideways (`.security-side` rebinds `--card-w` / `--card-h` so the turned card is as wide as the column's inside; `.security-turn` / `.security-turn-opp` rotate the portrait box ±90° about its centre with a half-difference offset, no inline styles), trash | deck in two `--pile-col` sub-columns of the same field grid (`.pile-cards`, half card − 2 px) — a grid split rather than a wrapper, because outside compact these cells live in different rows of the half grid. The avatar moves out of the `Field` DOM (a descendant of a transformed element cannot be flat): one element, in the half grid sharing the `right` area with the trash (kept clear by a margin) outside compact, absolute and flat in the board corner in compact. The arches hang lower (`--hand-sink` 0.3 card, `--opp-hand-show` 0.45 card) and the strips shrink (`--pivot-bottom` 26 px, `--opp-hand-reserve` 12 px). The 20° floor stays: with the thinner strips the natural angle would be ≈ 18° at 667×375 and ≈ 3° at 932×430, i.e. an almost flat board over most of the range; the floor keeps the table look and lets the fields use the extra height (fields 199 px at 667×375, 210 at 844×390; 740×360 keeps 21.6° with natural fields). `useTableTilt` additionally writes `--far-scale` = p / (p + plane·sin θ) (`farEdgeScale`), the projected width ratio at the far edge, so the flat opponent hand and avatar line up with the projected opponent battle area (CSS `--far-battle-edge`, a token list whose `50%` resolves at the absolute child). Alternatives: two avatar elements (one per mode; rejected: duplicate test hooks and markup); a fixed opponent inset (rejected: the projection changes with the angle and the field growth); the avatar inside the right column (rejected by the human brief: it would be tilted and take the security's height).
- Revision 2026-10-25 (human, 5): the avatar cell moves into the right column's lane: absolute in the strip beyond the field (own: below trash | deck, `right: --table-side`, width `--col-w`, height `--pivot-bottom` − 2 px — the field's near edge is unscaled, so it lines up exactly; opponent: above their trash | deck, `left: --table-side + --far-side-edge`, width `--col-w × --far-scale`, height `--opp-hand-reserve` − 2 px — matching the projected far edge). The hand cells span exactly the battle area (opponent: between the projected far-edge columns), so the arches are centred again. Hands 15 px further off the edges (`--hand-sink` 0.3 card + 15 px, `--opp-hand-show` 0.45 card − 15 px). Strips `--pivot-bottom` 36 px, `--opp-hand-reserve` 28 px (they now hold the avatars; the avatars are small, ≈ 34 / 26 px high). Tilt: 24.3° at 667×375 with natural fields, 20° with grown fields from ≈ 390 px height; the floor is kept for the reason above.
- Date / status: 2026-10-24, accepted (human revision + correction via orchestrator)

### ADR-042: Reveal as a board overlay; game page document lock

- Decision: the reveal is no zone. `zones/RevealOverlay.tsx` is an absolute, `pointer-events: none` layer inside `.game-board` (so it inherits the card size tokens and sits inside the `DndContext`), vertically centred on the board, rendered only while the own or the opponent's reveal is non-empty; only the cards (`RevealCards` in `Piles.tsx`: draggable `BoardCard`s with the `reveal` menu; `OpponentReveal`: read-only faces) take pointer events. The reveal flight still lands on the registered card (now in the overlay). The avatar moved into the freed right-column cell; the left column is breeding only. While `Board` is mounted, `useDocumentLock` sets `html[data-game-lock]` (index.css: html / body `height: 100dvh; overflow: hidden; overscroll-behavior: none`); `TestPage`'s `main` is the scroll container at every non-compact size (overscroll contained). Board cards are `touch-action: none`; the TouchSensor (150 ms hold, 6 px tolerance) is unchanged — revises ADR-038's "swipes keep scrolling the hand / battle row" to "swipes from outside the cards".
- Alternatives considered: keep a reveal drop zone under the overlay (rejected: the human wants no field; a drop target over the control row would steal drops meant for the halves); a portal to `document.body` (rejected: loses the board's `--card-*` tokens and the scoped stacking); `position: fixed` on body for the lock (rejected: resets scroll position and fights the pinned page bar; `overflow: hidden` + `overscroll-behavior: none` on html and body covers Safari rubber-banding and Chrome pull-to-refresh); `touch-action: manipulation` + TouchSensor `preventDefault` (rejected by the human brief: a card touch must never start a pan).
- Why: matches the old app's reveal presentation, frees vertical space for breeding and the avatar, and removes page-level touch interference on phones without touching other pages.
- Note 2026-10-25 (bug, human: lock scope): the lock covers only the page and the board. Dialogs, context menus and dropdown lists scroll by touch, wheel and keyboard. What blocked them was not the lock CSS: (1) board-scoped `GlassDialog` capped its content with `max-h-full` through auto-height wrappers (the Lightswind card), a percentage that never resolves — the content grew past the overlay and was clipped by its `overflow: hidden` instead of scrolling (independent of the lock); now `max-h-[calc(100cqh-2px)]` against the overlay (already a size container); (2) `GlassMenu` had no height cap or scroll box, so on a 375 px screen the field menu (451 px) was cut off; now a Floating UI `size` cap and an `overflow-y-auto overscroll-contain` panel like `GlassDropdown`; (3) the compact page bar's swipe handlers received the deck dropdown's pointer events through the React tree (portal bubbling): a swipe in the list hid the bar and captured the pointer; the handlers now ignore targets outside the bar's DOM. No dialog shows `BoardCard`s (card lists use `GameCard` buttons, no drag out — divergence #46), so `touch-action: none` never reaches a dialog. Board text: `.game-board` is `user-select: none` + `-webkit-touch-callout: none` (board-scoped dialogs and form controls opt back in; whole page while dragging).
- Note 2026-10-25 (human): the TouchSensor is no longer a 150 ms hold but a 12 px move (ADR-038 note); with `touch-action: none` on cards a touch on a card still never pans.
- Date / status: 2026-10-25, accepted (human via orchestrator)

### ADR-043: Rotate screen for portrait phones; APNG instead of a Lottie runtime

- Decision: the game page swaps the board for a `RotateScreen` on portrait phones (`(min-height: 600px) and (max-width: 549px)`, `usePortraitPhone` in `state/compact.ts`; below 600 px height compact landscape applies). Only `<Board />` is swapped in `TestPage` (conditional render); the relay session, game store and `boardUi` live above it, so rotating back remounts the board with the same state (mulligan / dialogs come back from their stores). `BoardDnd`'s unmount cleanup also resets `hoverStore` (dragging, hovered) so a rotation mid-drag cannot leave the wave paused. The human's Lottie (`frontend/public/animations/rotate-phone.json`, 512², 60 fps, 162 frames) was converted once to `rotate-phone.png`: APNG, 320×320 (2× the 160 px display), 81 frames at 30 fps (33 ms, same 2.7 s duration), loops forever, 256-colour palette with alpha, 142 KB. Conversion with temporary tooling outside the repo (session scratchpad): Playwright + `lottie-web` canvas renderer, `goToAndStop` every second frame, `canvas.toDataURL`; frames assembled with `upng-js` (`UPNG.encode(frames, w, h, 256, delays)`). The JSON stays in the repo as the source.
- Alternatives considered: `lottie-web` / `lottie-react` at runtime (rejected: CLAUDE.md excludes Lottie, extra JS on weak phones); a GIF (rejected: 1-bit alpha, jagged anti-aliased edges); WebM / video (rejected: alpha support uneven on iOS Safari); hiding the board with CSS while keeping it mounted (rejected: a hidden board still renders every action and portals such as the reveal flight would paint over the rotate screen; unmounting is cheaper and the state lives outside the board); keeping portrait gameplay (rejected by the human).
- Why: a static asset is the cheapest possible animation (decoded by the browser, no JS), matches the existing APNG approach (`my-security-apng.png`), and the swap keeps the game alive across rotations.
- Date / status: 2026-10-25, accepted (human via orchestrator)
