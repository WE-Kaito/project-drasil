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

## Auth: Better Auth → Arctic + own sessions — 2026-10-17

### Old code provided (intent only)

- none

### Created / changed

- `backend/package.json`, `frontend/package.json`, `package-lock.json` — `better-auth` removed from both workspaces; `arctic` added to backend.
- `backend/src/env.ts` — reads and validates env once; fails fast if `BACKEND_ORIGIN`, `FRONTEND_ORIGIN`, `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` or `DATABASE_URL` is missing.
- `backend/src/db/schema.ts` — `users` and `sessions` tables replace the Better Auth tables.
- `backend/src/db/client.ts`, `backend/src/server.ts` — read config from `env.ts` (Colyseus dispatch unchanged).
- `backend/drizzle/0000_auth_tables.sql` + `meta/` — deleted and regenerated; not applied.
- `backend/src/auth/session.ts` — token generation, sha256 hashing, expiry/refresh helpers, create/validate/invalidate session.
- `backend/src/auth/cookie.ts` — `drasil_session` and the two transient OAuth cookies.
- `backend/src/auth/middleware.ts` — `requireSession` Hono middleware with typed `session` / `user` / `sessionToken` variables.
- `backend/src/http/auth.ts` — `GET /api/auth/discord`, `GET /api/auth/callback/discord`, `POST /api/auth/logout`, `GET /api/auth/token`.
- `backend/src/http/app.ts` — mounts the auth routes; `/api/me` uses `requireSession` and returns the Discord CDN avatar URL.
- `backend/src/auth/auth.ts`, `backend/src/auth/discordIdentity.ts`, `backend/tests/discordIdentity.test.ts`, `frontend/src/auth/authClient.ts` — deleted.
- `backend/vitest.config.ts`, `backend/tests/session.test.ts`, `backend/tests/http.test.ts` — dummy env, session helper tests, route tests (no DB, no network).
- `shared/src/types/api.ts` — `MeUser.discordId` is now non-null.
- `frontend/src/data/auth.ts` — `loginWithDiscord()` (full-page navigation to the backend) and `logout()`.
- `frontend/src/components/features/auth/LoginPage.tsx` — uses `loginWithDiscord`; shows "Login failed, try again." on `?error=oauth`.
- `frontend/src/components/features/home/HomePage.tsx` — logout via `POST /api/auth/logout`.
- `frontend/tests/e2e/auth.spec.ts` — new spec for `?error=oauth`.
- `.env.example`, `CLAUDE.md`, `DRASIL-HANDBOOK.md`, `docs/ADR.md` (ADR-001 rewritten, ADR-017 replaced, ADR-018 added), `docs/progress.md`, this file.

### Assets copied verbatim

- none

### Divergences logged

- none

## Home shell, nav, lobby presence — 2026-10-17

### Old code provided (intent only)

- none

### Created / changed

- `shared/src/types/presence.ts`, `shared/src/index.ts` — `PresenceUser`, `PresenceMessage`, `PRESENCE_ROOM`, `PRESENCE_MESSAGE`.
- `backend/src/rooms/PresenceRoom.ts` — global presence room: static `onAuth(token, options, context)` reads `options.token` (falls back to `token`), 401 missing/invalid, 403 banned; per-user connection counting; sorted `presence` broadcast on join/leave.
- `backend/src/server.ts` — `gameServer.define(PRESENCE_ROOM, PresenceRoom)`.
- `backend/tests/PresenceRoom.test.ts` — 8 cases on a real Server + `@colyseus/sdk` client, session mocked (ADR-020).
- `frontend/src/state/presenceStore.ts` — Zustand store: status, users, count.
- `frontend/src/colyseus/adapter.ts` — only Colyseus import: `connectPresence()` / `disconnectPresence()`, token fetch, own reconnect with backoff 1s→15s, 10 tries.
- `frontend/src/components/atoms/Avatar.tsx` — dumb round avatar with initials fallback.
- `frontend/src/components/features/shell/AppShell.tsx` — sticky glass header (avatar, name, bell placeholder, logout), outlet, presence connector.
- `frontend/src/components/features/session/PresenceConnector.tsx` — connects on mount, disconnects on unmount.
- `frontend/src/components/features/home/HomePage.tsx` — three nav tiles (Decks, Training, Lobby).
- `frontend/src/components/features/{decks,training}/*Page.tsx`, `shell/PlaceholderPage.tsx` — "Coming soon" pages.
- `frontend/src/components/features/lobby/LobbyPage.tsx` — online count, status chip, user list with self on top.
- `frontend/src/main.tsx` — protected layout route with `/`, `/decks`, `/training`, `/lobby`.
- `frontend/tests/e2e/shell.spec.ts`, `frontend/tests/e2e/auth.spec.ts` — shell, tiles, lobby, 360px check; auth spec adjusted to the header.
- `backend/package.json`, `frontend/package.json`, `package-lock.json` — `@colyseus/sdk` (frontend dep, backend devDep), `zustand`.

### Assets copied verbatim

- none

### Divergences logged

- none

### Notes

- The live presence path (browser → real backend → room) is not exercised by automated tests; the F6 migration is applied, so the human can click it through.
- Follow-up fix: the header is the only blurred layer; `GlassPanel`/`GlassButton` got `blur={false}` (replaces `nested`), used by the tiles, the lobby panel and buttons on glass panes (ADR-021).

## GlassButton fork of Lightswind liquid-glass-button — 2026-10-17

### Old code provided (intent only)

- none

### Created / changed

- `frontend/src/components/atoms/GlassButton.tsx` — rewritten as a fork of Lightswind's `glass` recipe (dark values verbatim); surface span scales, text never does; `variant: 'glass' | 'discord'`, `size`, `fullWidth`, `icon`, `blur`; no framer-motion (ADR-022).
- `frontend/src/components/atoms/GlassPanel.tsx` — trimmed to the Lightswind card as-is plus blur token, border token and the mobile `--glass-alpha` pane.
- `frontend/src/components/atoms/lightswind/liquid-glass-button.tsx` — deleted; nothing imports it.
- `frontend/package.json`, `package-lock.json` — `lucide-react` removed (only the deleted file used it); `framer-motion` stays for the card.
- `frontend/src/components/features/home/HomePage.tsx`, `auth/LoginPage.tsx`, `shell/AppShell.tsx` — tiles with column content, login uses `variant="discord"`, header buttons without size overrides.
- `frontend/tests/e2e/shell.spec.ts` — backdrop assertions target the button surface span.

### Assets copied verbatim

- none

### Divergences logged

- none

### Notes

- Added `focus-visible` ring on the button; Lightswind ships `outline-none` with no focus style.

## GlassButton back to vanilla Lightswind — 2026-10-17

### Old code provided (intent only)

- none

### Created / changed

- `frontend/src/components/atoms/lightswind/liquid-glass-button.tsx` — re-added via `npx lightswind@latest add liquid-glass-button` (identical to the earlier copy). CLI side effects removed: `@plugin 'lightswind/plugin'` line in `index.css`, `src/lightswind.css`, `lightswind.config.json`, `src/hooks/`, duplicate `src/components/lightswind/`.
- `frontend/src/components/atoms/GlassButton.tsx` — thin pass-through: blur token, `blur` prop, 44px touch target below `sm` for `icon`/`sm` (icon also gets `min-w-11` so it stays round).
- `frontend/package.json`, `package-lock.json` — `lucide-react` re-added (imported by the Lightswind file).
- `LoginPage.tsx` — `variant="accent"` plus the three Discord gradient stops; `AppShell.tsx`, `HomePage.tsx` — custom button classes removed.
- `frontend/tests/e2e/shell.spec.ts` — backdrop assertion back on the button element.
- `docs/ADR.md` — ADR-022 superseded.

### Assets copied verbatim

- none

### Divergences logged

- none

## Nav tiles as glass cards, static header — 2026-10-17

### Old code provided (intent only)

- none

### Created / changed

- `frontend/src/components/features/home/HomePage.tsx` — tiles are `Link`s (with `aria-label` and focus ring) wrapping a `GlassPanel` with the card's vanilla `hoverEffect`; icon above label, `min-h-36`, `md:grid-cols-3`.
- `frontend/src/components/features/shell/AppShell.tsx` — header no longer sticky.
- `frontend/src/components/features/lobby/LobbyPage.tsx` — lobby panel blurred again.
- `frontend/src/components/atoms/GlassPanel.tsx` — JSDoc of `blur` updated.
- `frontend/tests/e2e/shell.spec.ts` — tiles are links; header not sticky; tiles/lobby blurred at desktop, no effective blur at 360px.
- `docs/ADR.md` — ADR-021 updated.

### Assets copied verbatim

- none

### Divergences logged

- none

## ASCII wave background in Digicode, hoverStore — 2026-10-17

### Old code provided (intent only)

- none

### Created / changed

- `frontend/src/components/organisms/AsciiWaveBackground.tsx` — Digicode ASCII wave canvas (ADR-023); `DIGICODE_GLYPHS` derived from the TTF cmap (52 glyphs, A–Z a–z) with a throwaway scratchpad script, no repo dependency.
- `frontend/src/state/hoverStore.ts` — minimal external store `{ hoveredId, dragging }`.
- `frontend/src/main.tsx` — wave mounted outside the router; app content in a `relative z-10` wrapper.
- `frontend/src/styles/tokens.css` — `@font-face` points to the TTF.
- `frontend/tests/e2e/background.spec.ts` — canvas fixed, click-through, aria-hidden, ≤ 0.5× size; `document.fonts.check('16px Digicode')` true.
- Lightswind `ascii-wave` added via CLI, read, then deleted (not imported); CLI side effects (`index.css` plugin line, `lightswind.css`, `lightswind.config.json`, `src/hooks/`) removed.
- `frontend/src/fonts/` (Bold, Light, message, .DS_Store) deleted.

### Assets copied verbatim

- `frontend/public/fonts/Digicode-Regular.ttf` (from `Digicode Regular.ttf`)
- `frontend/public/fonts/DIGICODE-LICENSE.txt` (the download's `digicode message.txt`, with a two-line source header)

### Divergences logged

- none

## Aurora background image, ghostwhite pastel wave glyphs — 2026-10-17

- Asset copied: `frontend/public/backgrounds/aurora-bg.jpg` (origin: provided by the human; downscaled with `sips -Z 2000`, re-encoded JPEG quality 80: 1499×2000, 234 KB); layered via a fixed `body::before` in `index.css`. Wave glyph colours changed to ghostwhite with a pastel tint atlas (ADR-023 update). Divergences: none.

## Mobile panes: teal tint token instead of grey — 2026-10-17

- `tokens.css`: `--glass-alpha` replaced by `--glass-tint` (desktop transparent, mobile `rgb(8 58 84 / 0.55)`); `GlassPanel` uses it as background colour under the vanilla gradient (ADR-024); 360px e2e asserts no blur and a non-transparent background. CLAUDE.md token list not edited by the agent (pending the human). Divergences: none.
- `aurora-bg.jpg` replaced by the human with a purple/blue version (1499×2000, 271 KB). Wave: dropout holes are a persistent per-cell mask re-rolled every 2nd frame (15 Hz), height flicker time factor halved, flow speed restored to 1, re-roll 0.02.

## Backend crash guards — 2026-10-17

- No old code involved. Trigger: the dev backend exited with `Connection terminated unexpectedly` after Neon closed an idle pooled connection (no pool `'error'` listener). Changed `backend/src/db/client.ts` (pool options + `'error'` listener), `backend/src/http/app.ts` (`onError`, `notFound`), `backend/src/server.ts` (calls guards); created `backend/src/process.ts`, `backend/tests/dbPool.test.ts`, `backend/tests/process.test.ts`; extended `backend/tests/http.test.ts`. CLAUDE.md Server rule added (orchestrator-approved). ADR-025. Divergences: none.

## Profile: display name + avatar picker — 2026-10-18

### Old code provided

- `legacy/frontend/src/utils/avatars.ts` — 131 selectable avatars (name, image, artist) in a fixed order; `profilePicture()` falls back to `Placeholder.png` for unknown names. The briefing said 133: that is the asset folder count (131 + `Placeholder.png` + `Mephismon_X.png`, which the list never references).
- `legacy/frontend/src/components/profile/ChooseAvatar.tsx` — flex-wrap grid (gap 4px, padding 5px); sprite 48px (32px below 1050px); unselected opacity 0.5; selected opacity 1, `rgba(220,220,220,0.2)` background, 2px dodgerblue outline; radius 3px; hover opacity 1 + `drop-shadow(0 0 3px #57a0ff)`; click plays a button SFX and saves immediately; tooltip "✒️ {artist}" following the cursor.
- `legacy/frontend/src/assets/profile_pictures/*.png`.

### Created / changed

- shared: `src/data/avatars.ts` (`AVATARS` as `{ id, artist }`, `DEFAULT_AVATAR_ID = 'pteromon'`, `isAvatarId`), `src/data/displayName.ts` (`normalizeDisplayName`, 2–24), `MeUser.avatar` → `avatarId: string` (non-null), `UpdateMeRequest`/`UpdateMeError`; tests `avatars.test.ts`, `displayName.test.ts`.
- backend: schema `avatar` → `discord_avatar`, new `avatar_id`; migrations `drizzle/0001_profile.sql` (generated by drizzle-kit, rename answered in its prompt) and `drizzle/0002_default_avatar.sql` (generated; backfill `UPDATE … SET avatar_id = 'pteromon' WHERE avatar_id IS NULL` added by hand before `SET NOT NULL`); `drizzle-kit check` clean; neither applied. New users get `avatar_id = 'pteromon'`; PATCH rejects `avatarId: null`. `upsertUser` no longer overwrites `displayName`. `src/http/me.ts` (`GET`/`PATCH /api/me`), `src/rooms/presenceNotify.ts` (`remoteRoomCall`), `PresenceRoom.updateDisplayName`. Tests `me.test.ts`, two PresenceRoom cases. ADR-026.
- frontend: `Avatar` atom shows the sprite uncropped (no rounding, ring or background; initials and Discord URL dropped), `GlassInput` atom, `data/avatars.ts`, `data/useUpdateMe.ts`, `/profile` route (`features/profile/ProfilePage.tsx`, `AvatarPicker.tsx`), header avatar + name link to `/profile` with a square pen overlay on hover/focus. Picker buttons are labelled by avatar id. e2e `profile.spec.ts`; shell/auth specs updated to `avatarId`.
- Picker uses a CSS grid with 48px sprites (40px below `sm`) per the approved design; the artist credit is the native `title` tooltip instead of a cursor-following one.

### Assets copied verbatim

- 131 sprites → `frontend/public/avatars/<slug>.png` (byte-identical, renamed by a scratchpad script driven by the legacy list). `Placeholder.png` not copied (no placeholder: every user has an avatar, default `pteromon`); `Mephismon_X.png` not copied (unreferenced in the old app).

### Deferred

- Click SFX on avatar selection (comes with the sound feature).

### Divergences logged

- #1 Avatar picker: unselected sprites at full opacity (intentional redesign, approved by the human)

## Glass saturate token — 2026-10-18

- No old code involved. Lightswind card, button and input carry `filter: saturate(220%)` (`saturate-[220%]`), which turned the subtle `--glass-gradient` into a strong blue on panels while the header (no saturate) stayed subtle. New token `--glass-saturate: 100%` in `tokens.css` (all breakpoints), applied as `saturate-[var(--glass-saturate)]` on `GlassPanel`, `GlassButton` (glass variant), `GlassInput` and `GlassNav`; tailwind-merge replaces the Lightswind class without `!`. The card's top gloss and bottom refraction spans stay vanilla. CLAUDE.md token list not edited by the agent. Divergences: none.
- Neutral glass tone (2026-10-18): tokens `--glass-gradient-neutral` (anthracite, alpha 0.09/0.07) and `--glass-tint-neutral` (transparent on desktop, `rgb(40 42 46 / 0.55)` below 768px, because the blue mobile tint made the neutral pane clearly blue at 360px); `GlassPanel` prop `tone?: 'blue' | 'neutral'` (default `blue`); the avatar picker uses `tone="neutral"`. e2e asserts the picker pane's computed gradient.
- Neutral tone darker (2026-10-18): `--glass-gradient-neutral` now `rgba(18,20,24,0.28)` / `rgba(14,16,20,0.28)` / `rgba(20,22,26,0.24)`; `tone="neutral"` dims the card's two white glare spans (its only direct `span` children) with `[&>span]:opacity-30`. The card's dark inset top highlight (2.5px, white 0.35) is a thin rim, not the dominant shine, so the shadow stays vanilla. Blue tone unchanged.
- Avatar accordion (2026-10-18): new molecule `frontend/src/components/molecules/GlassAccordion.tsx` (`GlassPanel` + header button with `aria-expanded`/`aria-controls`, rotating `faChevronDown`, CSS grid-rows height transition, `inert` + `invisible` when collapsed, `motion-reduce`). Children mount on the first open: hidden `loading="lazy"` images were still fetched by Chrome (131 requests with the grid collapsed). Lightswind `liquid-glass-collapsible` checked and not used: it needs `lucide-react` and framer-motion springs, nests a second blurred layer and ships its own gradients instead of our tokens. `/profile` wraps the picker in `GlassAccordion title="Avatar selection" tone="neutral"`, collapsed by default.

## /decks: card data pipeline, starter decks, read-only deck panel — 2026-10-18

### Old code provided

- `legacy/frontend/src/components/deckPanel/DeckPanel.tsx` (+ `LevelDistribution.tsx`, `DeckReadyCheck.tsx`; the picker dialogs `ChooseMainDeckSleeve`/`ChooseEggDeckSleeve`/`ChooseDeckImage`, `SortableDeckPanel` and `CustomDialogTitle` only skimmed) — 280×180 panel, grid layout and colours as transcribed into `features/decks/DeckPanel.tsx`; cards resolve by exact unique number, then first card whose `cardNumber` equals the part before `_`, else a Digimon token with the fallback number; the cover is hidden until cards are loaded, replaced by Hackmon when any card is missing; "N missing cards" only once cards are loaded; colour stripe sorts colours by count with ties in the order Blue, White, Green, Purple, Black, Red, Yellow and forces the last stop to 100 % only when all seven colours are present; level chart counts Digimon of the main deck only; ready chip checks main = 50, then bans/limits/choice restrictions over main + egg with ids cut at the first `_`.
- `legacy/frontend/src/utils/sleeves.ts` — 120 main sleeves and 14 egg sleeves with artists; unknown names fall back to the card backs. `utils/functions.ts` (`getCardTypeImage`, `handleImageError` → card back), `utils/tokens.ts` (`generalToken`), `hooks/useGeneralStates.ts` (`fallbackCardNumber = "1110101"`), `index.css` font faces (DeckPanel uses League Spartan 400 + 500 and Cousine 400; Naston unused).
- `legacy/backend/.../CardService.java` + `models/{Card,FetchCard,FetchCardName,FetchDigivolveCondition,DigivolveCondition,Restrictions}.java` — upstream URL, field mapping, image URL rule, fallback card.
- `legacy/backend/.../StarterDeckService.java` — the four starter decks, sleeves and cover URLs.

### Created / changed

- shared: `src/types/card.ts` (`Card`, `FALLBACK_CARD`, `cardImageUrl`), `src/data/sleeves.ts`, `src/data/starterDecks.ts`, `src/decks/{resolveCard,readiness,stats,index}.ts` (`indexCards`, `resolveCard`, `missingCount`, `deckReadiness`, `violatesRestrictions`, `typeCounts`, `levelCounts`, `levelBarHeights`, `colorStripe`, `colorStripeGradient`, `COLOR_HEX`); tests `sleeves.test.ts`, `starterDecks.test.ts`, `decks.test.ts`.
- backend: schema `cards` + `card_sync`, migration `drizzle/0003_cards.sql` (generated, renamed, NOT applied); `src/cards/{mapUpstreamCard,cardStore,cardDb,cardSync}.ts`, `src/http/cards.ts` (`GET /api/cards`), boot wiring in `server.ts`; tests `mapUpstreamCard.test.ts`, `cardSync.test.ts`, `cards.test.ts`, fixture `tests/fixtures/upstreamCards.ts`. ADR-027.
- frontend: `data/useCards.ts`, `data/sleeves.ts`, `molecules/ViewToggle.tsx`, `features/decks/{DeckPanel,DecksPage}.tsx`, font faces in `styles/tokens.css`, `font-spartan`/`font-cousine` theme fonts in `index.css`; e2e `decks.spec.ts`; `shell.spec.ts` placeholder test now covers `/training` only. ADR-028, ADR-029.
- Lightswind `cool-theme-toggle` added via CLI, read and deleted with its side effects (dependencies, `lightswind.css`, `src/hooks/`, `src/components/lightswind/`, `frontend/node_modules`): it is hard-wired to the `dark` class on `<html>` and localStorage. `ViewToggle` re-implements its track/knob/icon animation with Tailwind transitions and glass tokens.

### Assets copied verbatim

- 120 main sleeves → `public/sleeves/main/<slug>.<ext>` (112 png + 8 jpg: `default` = `cardBack.jpg` and the seven `default-<colour>`); 14 egg sleeves → `public/sleeves/egg/` (`default.jpg` = `eggBack.jpg`, `negamon.png` from `main/`). Not copied: `Gammamon_Pink.png`, `Lilithmon.png`, `belphemon_sleep_mode.png`, `elizamon.png` (unreferenced).
- `public/cards/{card-back.jpg,egg-back.jpg,hackmon.webp,token.jpg}`, `public/fonts/{LeagueSpartan-Regular,LeagueSpartan-Medium,Cousine-Regular}.ttf`. 141 files in total (the 4 card-type icons first copied were removed again with divergence #2).

### Deferred

- Drag-sort, sleeve/cover pickers, delete, edit navigation, sounds, lobby view of the panel → deck editor step.

### Divergences logged

- #2 Deck panel type icons: Font Awesome instead of legacy PNGs (intentional redesign, approved by the human).
- #3 /decks loading view instead of panels while card data loads (intentional redesign, approved by the human). Lightswind `magic-loader` was added via CLI, read and deleted (canvas particles with per-frame JS and random sparkles); `atoms/MagicLoader.tsx` re-implements its look in CSS, `molecules/LoadingView.tsx` wraps it.
- Otherwise none (read-only step). Known old bugs not reproduced, by design of the approved pipeline: shared mutable card list, no fetch timeout or error handling, one bad card aborting the whole refresh, delete-all + save-all, linear card lookups, boot-relative 24 h schedule.

### Notes for the deck editor step

- The old deck routes had no ownership checks (any user could modify any deck id). The new deck routes must check the owner.
- The served card array is sorted by unique number (the old list kept upstream order). Check against the old card browser when it is ported.

## /decks/:id: view-only deck details + card details — 2026-10-18

### Old code provided

- `legacy/frontend/src/pages/Deckbuilder.tsx` — three columns (details 380px with big image, deck, search); with an id it loads that deck (`setDeckById`: exact unique number, else fallback card). Name input 35ch.
- `components/deckbuilder/DeckSelection.tsx` — stats bar, sorted `[...egg, ...main]` grouped by unique number (plain object, see divergence #4), stack rendering (offsets 5/10/15px, max 4 drawn), count row with −/+ (yellow count above 4), `neon-inset-glow`. `DeckbuilderCard.tsx` — deck card 100px (`!important`, divergence #6), hover sets hoverCard, click selects. `components/deckPanel/LevelDistribution.tsx` (already ported).
- `hooks/useDeckStates.ts` — `sortCards` (three stable sorts), `setDeckById`; `hooks/useGeneralStates.ts` — global hoverCard/selectedCard.
- `components/cardDetails/{CardDetails,ColorSpan,EffectCard,EffectVariant,HighlightedKeyWords,KeywordTooltip}.tsx`, `utils/effectTiming.ts` — details layout and box styles, hover-wins-over-selected per field (with `cardNumber` falling back to the selected card), highlighter classes and chip styles, 24 timings, 222 traits, 42 keyword explanations and 38 ruling slugs. The other remaining deckbuilder files (`DeckImport`, `SearchForm`, `FetchedCards`, `FetchCard`, `UpdateDeckButtons`) were read for scope only: editor parts.

### Created / changed

- shared: `src/types/deck.ts` (`DeckDto`, `DeckNotFound`, `isStarterDeckId`, `STARTER_ID_PREFIX`), `src/decks/sort.ts` (`sortDeck`, `groupStacks`), `src/effects/{timing,traits,keywords,tokenize,index}.ts` (data lists extracted verbatim by script from the old files); tests `deckSort.test.ts`, `effects.test.ts`.
- backend: schema `decks` (`main`/`egg` as `text[]`, index on `owner_id`), migration `drizzle/0004_decks.sql` (generated, NOT applied), `src/http/decks.ts` (`GET /api/decks`, `GET /api/decks/:id`; unknown, foreign and starter ids → 404 `not_found`); test `decks.test.ts`.
- frontend: route `/decks/:id`; `state/{cardSelectionStore,useMediaQuery}.ts`; `data/{useDeck,useMyDecks}.ts`; atoms `CssTooltip`, `GlassDialog`; molecule `LevelChart` (moved out of `DeckPanel`); `features/cards/{CardDetails,CardDetailsPanel,CardDetailsDialog,EffectText,effectTokens,shownCard}`; `features/decks/view/{DeckDetailPage,DeckNamePill,DeckStatsBar,DeckStacks,DeckStack,StackCard}.tsx`; `DecksPage` lists own decks and both panel actions navigate to `/decks/<id>`; `styles/cardDetails.css` (special-box, ACE metal, stacks scrollbar, `neon-inset-glow`), fonts `font-awsum`/`font-sakana`; e2e `decks-view.spec.ts`. ADR-030.
- The deck view resolves entries like the old deckbuilder (exact unique number, else the fallback card); the `/decks` panels keep `resolveCard` (base-number fallback for unknown alt arts) from the previous step.

### Assets copied verbatim

- 13 attribute icons → `public/icons/attribute/{virus,data,vaccine,free,variable,unknown}.png` and `public/icons/attribute/appmon/{god,game,life,navi,social,system,tool}.png`.
- Fonts → `public/fonts/AwsumSans.otf`, `public/fonts/Sakana-Regular.ttf` (from `Sakana_Regular.ttf`). AwsumSans Bold is not used by these views.

### Deferred

- Editor parts (name input, −/+ per stack, import/export, save/delete, card search column, sounds `place-card`/`trash-card`) → deck editor step; marked with `TODO(editor)` comments.
- Game-only details parts (linked cards box, inherited-from-digivolution-cards box, click-to-target on timings, details view setting).

### Divergences logged

- #2 extended (type icons in details and stats bar, effect-heading icons), #4 (fallback stack order, approved), #5 (mobile details dialog, approved), #6 (100px deck cards reproduced, approved: no), #7 (tooltip placement, approved: no).
- Old quirks reproduced as data/behavior, not divergences: the "Enf of Opponent's Turn" timing, four keywords without ruling slug (Ascension, Detach, Engage, Guard), Burst Digivolve cutting the last character, the BT19-100 first-chip workaround, traits rendered as inline-blocks so " | " loses its leading space ("Holy Knight| Royal Knight"), `Lv.` 0 / `Play:` 0 defaults.

### Redesign pass (same day)

- Divergences #8 (centred details header, image/details toggle persisted in `cardSelectionStore.detailsView`) and #9 (glass name pill, glass stack area without border and glow, fanned stacks with the front card at the bottom, stats bar `rgba(255, 214, 231, 0.24)` aligned to the stack area), both approved.
- Created: `features/cards/DetailsViewToggle.tsx`. Removed: the `neon-inset-glow` keyframes and `animate-neon-inset-glow` token.

### Correction pass (same day)

- Stack area back to a plain container; every stack is its own small glass panel with the fan front-bottom, copies 5px up behind at the same x; hatch dropped (divergence #9 reworded).
- #6 decided: fixed card sizes per breakpoint, 5:7 (61×85, 70×98 from 391px, 80×112 from 500px, 90×126 from 768px, 100×140 from 1000px).
- #7 decided: `@floating-ui/react` added (ADR-031), `molecules/Tooltip.tsx` for keyword pills, type/attribute icons and the ACE badge; `atoms/CssTooltip.tsx` removed.
- Mobile details dialog is black glass: `GlassPanel tone="dark"` with tokens `--glass-gradient-dark` and `--glass-tint-dark` (mobile `rgb(10 12 16 / 0.85)`), used only there.
- Follow-ups: `atoms/GlassTile.tsx` (framer-free tint-only glass div) for stack tiles; count in a flush `GlassTile` pill under each tile; the outer stack box is back in pale pink (border `rgba(255, 214, 231, 0.35)`, tint `rgba(255, 214, 231, 0.06)`), divergence #9 updated.
- Details column empty state: renders nothing (no card back, no toggle), width reserved (divergence #10).
- Name pill removed from the view (name in the page bar; `DeckNamePill.tsx` deleted, `TODO(editor)` placeholder), big details image full column width (#8, #9 updated). `PageBar` title is centred on every page: three-column grid (`1fr · minmax(0,auto) · 1fr`), back button left, actions right, title truncates.
- Mobile deck view: full-width stack box and compact stats bar without level chart below md (divergence #11). NOTE: stats bar will be fully refactored later (human note 2026-10-18).
- Mobile: the stack box fills the remaining screen height via the shell's flex column (main `flex-1 basis-0 min-h-0`, box `flex-1 min-h-0`), page does not scroll (divergence #11 updated).

## 2026-10-19 — /decks/:id: resizable image/details split column (desktop card details)

- Old code provided: none (redesign requested by the human).
- Created: `frontend/src/state/detailsSplitStore.ts` (external store, clamp 10..90, default 50, `localStorage` key `drasil.cardDetailsSplit` in try/catch), `features/cards/SplitColumn.tsx` (image box, separator with pointer capture and keyboard, details box; drag writes only `--split` and the frame geometry via refs, commit on pointer up), `features/cards/SplitFrame.tsx` (pure `frameGeometry` + masked single glass element and stroke-only SVG, ADR-032).
- Changed: `CardDetailsPanel.tsx` (no toggle, image and details at once), `DeckDetailPage.tsx` (desktop main keeps `flex-1 basis-0 min-h-0` so the page never scrolls; the column is `h-full min-h-0` in a `grid-rows-1`, no sticky), `cardSelectionStore.ts` JSDoc (`detailsView` mobile-only), `tests/e2e/decks-view.spec.ts` (desktop details tests rewritten, new separator drag/keyboard test).
- Assets copied: none.
- Divergences: #12 (approved), #8 and #10 amended.

## 2026-10-19 — /decks/:id: Vista-style deck window with sort buttons

- Old code provided: none (redesign requested by the human).
- Created: `shared/src/decks/sortStacks.ts` (+ `shared/tests/sortStacks.test.ts`), `frontend/src/components/organisms/GlassWindow.tsx` (dumb Vista Aero frame: title/controls slots, unblurred client area), `molecules/SortButton.tsx` (tri-state icon button), `features/decks/view/DeckSortButtons.tsx` (DP/Lv/Cost cycle, one key at a time).
- Changed: `DeckDetailPage.tsx` (window `flex-1 min-h-0` in the deck column, sort state via `useState`), `DeckStacks.tsx` (no max height, no pink frame; fills the client area and scrolls), `DeckStatsBar.tsx` (title-bar sizes), `tests/e2e/decks-view.spec.ts` (fixture DP values, window/sort tests, layout checks on the window).
- Assets copied: none.
- Divergences: #13 (approved), #9 and #11 amended.
- Follow-ups: deck view max width 1292px so seven 110px stack tiles fit the window at full width (e2e at 1600×900; since 2026-10-20 1412px for eight columns, editor 1868px, e2e at 1920×1080). Card details split rebuilt as one title-less `GlassWindow` with two `GlassWindowPane`s split by a frame band (`SplitFrame.tsx` deleted, ADR-033 supersedes ADR-032, divergence #12 amended); `GlassWindow` title bar optional, `client={false}` for pane layouts; new token `--glass-gradient-window` for window frames only.

## 2026-10-20 — Custom cursors

- Old code provided: `legacy/frontend/src/App.css` lines 50–90 (cursor rules) and the folder `legacy/frontend/src/assets/cursors/`. They told us: body arrow `Arrow_Down.cur`; `button`/`.button` neon select (`!important`); `input`/`textarea`/`.text` blue glass text cursor (`!important`); `.MuiPopper-root` arrow; `.custom-hand-cursor`/`.custom-grab-cursor` sticker grab/grabbing; every rule with an `auto` fallback.
- Created: `frontend/src/styles/cursors.css` (imported in `index.css`): base-layer rules for `body`; `button, [role='button'], a, summary`; `input, textarea, [contenteditable='true']`; `[role='tooltip'], dialog` (Floating UI tooltips and modal dialogs as the `.MuiPopper-root` equivalent); utilities `cursor-hand` (old `.custom-hand-cursor`) and `cursor-grab-custom` (old `.custom-grab-cursor`) for the board drag. e2e `tests/e2e/cursors.spec.ts`.
- Assets copied (verbatim, 5 cursors) to `frontend/public/cursors/`: `Arrow_Down.cur`, `Neon Normal Select Cyan.cur` → `neon-select.cur`, `BlueglassTextSelect.cur` → `blueglass-text.cur` (renamed only: no spaces in URLs), `sticker-grab.cur`, `sticker-grabbing.cur`.
- Notes: links (`a`) and `summary` also get the neon select cursor (old app: only `button`/`.button`); `!important` overrides `cursor-pointer`/`cursor-not-allowed` on buttons as in the old app; `cursor-help` on stack cards and keyword pills and `cursor-row-resize` on the details separator stay. Safari ignores `.cur` and shows `auto` (same as the old app).
- Divergences: none new.

## 2026-10-20 — Page bar title decode effect

- Old code provided: none (new effect requested by the human).
- Created: `frontend/src/components/molecules/DecodedTitle.tsx` (per-letter spans with a `--i` CSS variable via `style`, since `attr()` in `calc()` is not broadly supported; stagger 35ms capped so titles finish within 1.2s; skipped when Digicode is not loaded), `frontend/src/styles/decode.css` (keyframes and utilities `decode-final` / `decode-glyph`, none under reduced motion), e2e `tests/e2e/page-title.spec.ts`.
- Changed: `PageBar.tsx` (h1 `relative`; the letter row itself sizes it and truncates long titles with an ellipsis). An earlier invisible sizing copy was one kerned text run, a fraction of a pixel narrower than the per-letter spans, so fitting titles showed an ellipsis; removed. Digicode glyph boxes clip their overhang so they add no overflow. Letters flip in place: each cell is the final League Spartan character (transparent until its switch) with the Digicode glyph absolutely centred over it at a fixed 0.66em (Digicode is monospaced, advance 0.88em, ink ~0.57em), so width and start position never change; no measuring.
- Assets copied: none. Divergences: none (new behaviour, not a port).

## 2026-10-20 — Deck editor (search, stacks +/−, save/delete, statistics, pickers)

- Old code provided: `legacy/frontend/src/components/deckbuilder/{SearchForm,FetchedCards,FetchCard,DeckbuilderCard,UpdateDeckButtons}.tsx`, `legacy/frontend/src/hooks/useDeckStates.ts` (filter/add/remove/save), `legacy/frontend/src/components/deckPanel/DeckPanel.tsx` plus its `ChooseMainDeckSleeve.tsx` (picker dialog layouts), `legacy/frontend/src/assets/gatchmon.png`. They told us: the 17 search fields and their semantics (AND, substring vs. exact, `cardType.includes`, trait trim/upper, effect OR over 14 fields, colours AND, alt arts via "_P"/"-E", consecutive duplicate drop), 1400ms debounce only for name/number/effect/illustrator/DP, CLEAR keeps alt arts; ≥2000 results show Gatchmon; left click adds, right click selects, alt arts with a broken image disappear; deck rules (50 / 5 / 4 per base number in its list, six rule cards exempt in main, Digi-Egg → egg, new copies at the front); save order `sortCards`, default cover = last card of the sorted main deck; pickers: unique deck cards for the cover, all sleeves with "✒️ artist" tooltip, chosen bright / others dimmed.
- Created: shared `decks/filter.ts` (`CardFilter`, options, `buildSearchIndex`, `filterCards`, `isFilterEmpty`, `filterChange`), `decks/rules.ts` (limits, `canAddCard`, `addCard`, `removeOne`, `removeFromDeck`, `isOverCopyLimit`, `validateDeck`, `sortDeckIds`, `coverCode`, `defaultCover`, `MAX_DECKS`), `decks/statistics.ts`, `decks/draft.ts`, `colorStripeFromCounts`; types `DeckDto.statistics`, `StarterDeckDto`, `DeckWriteRequest`, `DeckQuota`, `DeckWriteError`. Backend: `decks.statistics` column + migration `0005_deck_statistics.sql` (generated, not applied), `cards/cardIndex.ts`, routes `GET /api/decks/quota`, `GET /api/decks/starters`, `POST /api/decks`, `PUT /api/decks/:id`, `DELETE /api/decks/:id` (writes 403 for banned users). Frontend: atoms `GlassSelect`, `GlassCheckbox`, `GlassInput compact`, `GlassDialog size`; `PageBar center`; `state/deckEditorStore.ts`; data `useSearchIndex`, `useStarterDecks`, `useDeckQuota`, `useDeckMutations`, `deckDraft`; features `decks/NewDeckTile.tsx`, `decks/view/DeckView.tsx`, `decks/editor/*` (DeckEditor, DeckNameInput, SaveDeckButton, DeleteDeckButton, DeckAssetsRow, CoverPickerDialog, SleevePickerDialog, CardSearchForm, CardSearchPanel, SearchResults); route `/decks/new`. Tests: shared `cardFilter`, `deckRules`, `deckStatistics` (incl. draft); backend `decks.test.ts` rewritten with an in-memory db fake; e2e `deck-editor.spec.ts`, `decks.spec.ts` / `decks-view.spec.ts` moved to the starters endpoint and statistics. `frontend/tsconfig.node.json` uses bundler resolution so e2e specs can import `@drasil/shared` fixtures.
- Assets copied: `legacy/frontend/src/assets/gatchmon.png` → `frontend/public/images/gatchmon.png` (verbatim).
- Deferred: sounds (place-card on result click, also for rejected adds; trash-card), import/export, panel drag sorting.
- Divergences: #15–#24 (approved; #23 old bug fixed with approval, #24 cover follows removals).

## 2026-10-20 — Deck import / export dialog, copy to collection

- Old code provided: `legacy/frontend/src/components/deckbuilder/DeckImport.tsx` and `importDeck` / `exportDeck` in `legacy/frontend/src/hooks/useDeckStates.ts`. They told us: PD = JSON array of unique numbers, TTS = JSON array of base numbers, Text = "// name", blank line, "count name number" per base number; export resolves entries like the deckbuilder (unknown ids export as the fallback "1110101"), main deck first. Import: pd/tts must be a non-empty JSON string array (an "Exported from …" first entry is dropped) whose ids all exist (pd by unique number, tts by base number); entries are then looked up by unique number and unknown ones dropped silently (text lines likewise); Text "//" sets the name while parsing, so it sticks even when the import fails; >5 eggs or >50 main → invalid, >4 per base number over the whole deck (rule cards exempt) → invalid; Digi-Eggs → egg deck. Statuses show for 3.5s; "Copied" only after the clipboard accepted the text.
- Created: `shared/src/decks/importExport.ts` (+ `shared/tests/importExport.test.ts`), `frontend/src/components/atoms/GlassTextarea.tsx`, `frontend/src/components/features/decks/io/DeckIoButton.tsx`; store action `replaceLists` (cover follows like on removal, #24). Changed: `DeckEditor.tsx` and `DeckDetailPage.tsx` (button in the page bar), Save / Delete icon colours, `decks-view.spec.ts` (view mode now has the Import / Export button), e2e in `deck-editor.spec.ts`.
- Assets copied: none. Divergences: #25 (approved).
