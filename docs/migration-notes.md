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

## 2026-10-20 — F4: game reducer in `shared/` (phase 1 of the board)

- Old code provided: `legacy/frontend/src/hooks/useGameBoardStates.ts`, `hooks/useGameWebSocket.ts`, `components/game/**` and `components/Card.tsx` (behaviour only), `utils/tokens.ts` + `assets/tokens/`, `utils/types.ts`, `legacy/backend/.../websocket/game/GameWebSocket.java`, `models/GameRoom.java`, `GameCard.java`, `Modifiers.java`. They told us: the server re-broadcast its own board state after every move, so its rules are what players saw (face rule order, reset zones hand/deck/eggDeck/trash, token destroy zones incl. security and breeding, stacking inheritance on any non-empty destination, tilt transfer); `moveCardToStack` "Top" = index 0 (security / deck top, and under a Digimon stack for training); stack drags take `cards[0..stackSliceIndex]` and replay single moves; unsuspend-all skips stacks whose top is SICK; pass turn needs own memory < 0, `progressToNextPhase` clears the attack phases; automations: draw in DRAW / hatch in BREEDING (only on own turn), UNSUSPEND ALL → next phase, entering UNSUSPEND with nothing suspended (any tilted card, SICK too) → next phase; mulligan reshuffles the original hand + deck and deals 5, security is 5 from the deck after the mulligan; modifier menu caps 6 keyword tags (markers SICK / TAUNT / IMMUNE have own toggles) and 3 colours, no submit without a colour; appmon link stages Stnd. / Sup. / Ult. (lead's discovery list).
- Created: `shared/src/types/actions.ts` (`Action`, `MoveTarget`, `ServerAction`), `shared/src/reducers/{applyAction,zones,context,initialState,index}.ts`, `shared/src/automations/{faceRules,zoneRules,modifiers,stacks,suggested,index}.ts`, `shared/src/data/tokens.ts`; exports in `shared/src/index.ts`. Tests: `shared/tests/reducer/*.test.ts` (291 cases: setup, piles, moveCard, moveStack, linked, card actions, gauges, automations, structural sharing, scripted turn, token catalog).
- Assets copied (verbatim, 19 files): `legacy/frontend/src/assets/tokens/*` → `frontend/public/tokens/`.
- Not reproduced: the client switch MULLIGAN → GAME_IN_PROGRESS on an own move (unreachable: dragging required GAME_IN_PROGRESS). Seat authority stays on the server; the reducer only touches the acting seat's zones and rejects `nextPhase` from the seat without the turn (legacy: UI guard). The reducer counts the 6 keyword tags without the markers; the legacy menu counted the markers too (the menu will keep that).
- Divergences: #26, #29, #30, #31 (approved); #27, #28, #32–#37 (approved: no).

## 2026-10-20 — Board core: single-player test board at /test (phase 2)

- Old code provided: `legacy/frontend/src/components/game/**`, `components/Card.tsx`, `pages/GamePage.tsx`, `hooks/useGameUIStates.ts`, `hooks/useGameBoardStates.ts` (behaviour and visuals only). They told us: memory bar = 21 round buttons 10…1, 0, 1…10, values between 0 and the current memory lit in the side colour, log `【MEMORY】﹕old±new`; phase indicator shows BOOTING until the game runs, click = next phase on the own turn, MAIN passes only with memory < 0 ("Please set memory before passing turn."); UNSUSPEND ALL only on the own turn in UNSUSPEND while something is suspended; mulligan prompt "MULLIGAN?" YES / NO; deck click draws (game running), three utility buttons (reveal top, top → trash, top → security), deck / egg bottom strips with the count; egg click hatches; trash shows the top card and opens a dialog; security drop shows Face Up / Face Down × Top / Bot; menus per zone (deck, hand, field, security, trash, dialogs) with their labels; top-card badges (final DP = printed + linkDP + plusDp, green / pink, sec. attack on a shield, level with a smaller "Lv.", ACE-n, keyword chips, "treated as" colour emojis, SICK / TAUNT / IMMUNE overlays); stack drag icon on cards above the bottom one drags `cards[0..index]`; hand eye icon for shown cards; log strings for every action; effect highlight 2.6 s, target 3.5 s; modifier menu: DP ±1000, sec. attack ±1, up to 3 colours, 30 battle keywords, 6 tags incl. markers, no save without a colour.
- Created: `frontend/src/state/{cardRegistry,gameStore,topCardInfo}.ts`; `frontend/src/colyseus/{relayTypes,localRelay}.ts`; `frontend/src/components/atoms/{GameCard,GlassMenu}.tsx`; `frontend/src/hooks/useContextMenu.ts`; `frontend/src/components/organisms/IndicatorLayer.tsx`; `frontend/src/components/features/game/` (`TestPage`, `StartScreen`, `Board`, `BoardInteractions`, `useGameRelay`, `boardUiStore`, `cardFace`, `log/describeAction`, `dnd/{dropModel,DropZone,BoardDnd}`, `zones/{BattleArea,StackView,BoardCard,TopBadges,Hand,Piles,Controls}`, `menus/{menuEntries,CardListDialog,BoardDialogs}`); `frontend/src/styles/game.css`; `frontend/vitest.config.ts` + `frontend/tests/unit/*` (35 tests); `frontend/tests/e2e/{gameFixtures,game-test.spec,game-perf.spec}.ts`. Changed: `main.tsx` (route `/test`), `AsciiWaveBackground` (`data-paused`), `cards/shownCard.ts` (token lookup for the details view), `index.css`, `frontend/package.json` (`@dnd-kit/core`, `test` script), `tsconfig.node.json`.
- Assets copied: none. Lightswind `animated-meteors-link` is a Pro component: `npx lightswind@latest add animated-meteors-link` stops with "requires an API key"; it wrote no files (no CLI side effects to clean). The curved link + one-shot meteor trail is re-implemented in `organisms/IndicatorLayer.tsx` (SVG + CSS).
- Divergences: #38 (approved); #39–#48 (approved: no).

- Revision 1 (2026-10-21, human sketch): the board is a slim control row (phase, memory bar, unsuspend-all, mulligan, token, stack mode, log) above a 3-row grid — left column avatar + name (`zones/PlayerBadge.tsx`, `Avatar` atom) / breeding / egg deck, right column reveal / trash / deck (three action buttons stacked beside the pile), battle area over rows 1–2 in the middle 11 columns, row 3 security (3 columns) + hand (8 columns). Implemented as 4 tracks (`auto | 3fr | 8fr | auto`); below `sm` the security cell shows only the shield and count. E2E: layout order/position assertions at 1920 and 390×844 (`expectSketchLayout`).
- Revision 1, addendum (2026-10-21): 13 × 8 proportions on 4 column tracks (`card-w + 1rem | 3fr | 8fr | card-w + 2.5–3rem`) and 8 rows (`minmax(card-h / 2 + 0.5rem, 1fr)`, avatar row 0.8fr): left avatar 1 / breeding 3 / egg 2 rows, right reveal / trash / deck 2 rows each, battle area rows 1–6, security (left column + 3) and hand (8 + right column) in rows 7–8. From md the board fills the viewport under the control row (no page scroll); the log accordion under the board is gone, the log opens from the control row at every size. Measured cell heights (px; board / avatar / breeding / egg / battle / reveal / trash / deck / security + hand): 1920×1080 892 / 86 / 338 / 222 / 662 / 201 / 222 / 222 / 222, no page scroll; 1600×900 712 / 78 / 264 / 173 / 531 / 169 / 173 / 173 / 173, no page scroll; 1366×768 687 / 78 / 253 / 166 / 513 / 165 / 166 / 166 / 166 with 100 px page scroll (the 140 px card minimum does not fit 768 px); 390×844 557 / 53 / 210 / 138 / 413 / 125 / 138 / 138 / 138, no page scroll. E2E `expectSketchLayout` checks order, spans, proportions and that every pile fits one card.
- Revision 2 (2026-10-21, human): every grid cell is sized by the grid only (`min-h-0 min-w-0 overflow-hidden`, fixed rows on phones, fr rows of the viewport-filling grid from md); battle / breeding / hand padding 6 px (16 px on top for the badges); the "under" zone and the colour badges moved inside the stack box (#51). Security is a fanned face-down stack with the legacy animation over the top card and a static count badge (#49, ADR-039). Reveals flip big in the centre and fly into a snap carousel (`zones/RevealFlight.tsx`, `boardUi.revealing` set from the action stream, #50). Old code read: `components/game/PlayerBoardSide/PlayerSecurityStack.tsx` and `assets/lotties/` (it renders `my-security-apng.png`, not a Lottie JSON). Asset copied verbatim: `legacy/frontend/src/assets/lotties/mySecurity.json` → `frontend/public/lotties/mySecurity.json`. Dependency: `lottie-web` (frontend). E2E: cell boxes identical after 20 battle cards, 10 hand cards and a 5-card breeding stack; security stack + animation; centred reveal flight, landing and carousel controls.
- Revision 3 (2026-10-21, human): bottom row (security + hand) exactly one card + 14 px high; side columns one card + 12 px wide, built as flex columns with fixed pile boxes (one card + count strip): left avatar / breeding (rest) / egg, right reveal (rest) / trash / deck tools (the three deck buttons, horizontal, between trash and deck) / deck; security as a container of sideways face-down cards with a pile menu Shuffle / Look at stack (#52); the card details column takes its height from the viewport-filling flex row (`min-h-0`), so hover / select never moves anything (e2e). Measured: bottom row 154 px at 1920×1080 and 1600×900 (card 140), 99 px at 390×844 (card 85); side columns 112 px (card 100), 73 px at 390 (card 61); no page scroll at 1920×1080, 1600×900 and 390×844.
- Revision 4 + decisions (2026-10-21): legacy `utils/effectKeywords.ts` and `utils/functions.ts` read (permission granted): standalone keyword lines only, Decode / Succession / Partition / Decoy labels shortened, ＜Security Attack ±n＞ summed; tamers with DP `BT12-092, BT17-087, BT13-095, BT13-099, EX2-007, BT21-086`; modifier menu for `Digimon` / `Digimon/Option`; log labels `convertForLog` (BA n / Tamer n slots no longer exist, so "Battle Area" stays). Ported to `shared/src/effects/fieldKeywords.ts` (+ `shared/tests/fieldKeywords.test.ts`) and used in `topCardInfo`. Reducer: #37 fixed (whole stacks keep `suspended` and take their linked cards; `shared/tests/reducer/moveStack.test.ts`). Log: #40 fixed. Security animation: APNG copied verbatim (`legacy/frontend/src/assets/lotties/my-security-apng.png` → `frontend/public/animations/`), lottie-web and `public/lotties/` removed. Board: only the top card tilts (brightness .7), battle padding = tilt clearance, security as a left-aligned upright row (onto the pile = top, right of it = bottom), height step 90×126 below 800 px viewport height, reveal cards scale to their cell. Details column jump: the shell is only `min-h-dvh`, so the board row's height followed its tallest child; a long card text grew the details column (951 → 1455 px at 1920×1080), page and board grew with it, the hovered card slid away and the hover ended (oscillation). Fix: from md the page `main` has the viewport height (`100dvh − 7rem − 1px`), the column `h-full min-h-0 overflow-hidden`; e2e samples every box of the column and the board during a long-text hover.
- Revision 5 (2026-10-21, human): `PlayerHalf` (own half + mirrored read-only opponent half from `zones/OpponentZones.tsx`), control row between them, bottom row egg deck | security | hand | deck, left column avatar / breeding, right column reveal / trash / deck tools; security drop zones = pile (top) + under zone right of the pile; breeding `overflow: visible`, tilted cards never shrink (#53 rejected); piles with count badges and an inner under zone (#56); card sizes by viewport height (#55, ADR-040). Measured: 1920×1080 → 100×140 cards, halves 450 px + control row 40 px; 1600×900 → 80×112, halves 360 px; 1366×768 → 61×85, halves 294 px; 390×844 → 61×85, halves 299 px + control row 74 px; no page scroll at any of them.
- 2026-10-21 (human): battle rows in both halves start from the centre (`justify-content: safe center`, start-aligned scrolling on overflow). The home tile "Training" is now "Test" → `/test` (page bar title "Test"); the `/training` placeholder page and the unused `PlaceholderPage` are removed, `/training` redirects to `/test`.
- 2026-10-21 (human): board pages use a game shell — `AppShell variant="game"` renders no app header, the page's `PageBar pinned` takes its place (full-bleed header look at the top, 56 px, no pill / morph); presence moved to the parent `SessionLayout` so both shell variants share one connection. Height budget recomputed (available = 100dvh − 72 px): 1920×1080 → 100×140, 1600×900 → 90×126, 1366×768 → 70×98, 390×844 → 61×85 (width step), no page scroll anywhere.
- 2026-10-21 (human): drag preview at the exact on-board card size (measured from the source image), a stack drag previews the whole slice with fan and linked cards, the dragged cards stay as ghosts (`data-ghost` on the card wrappers, `data-dragging` on the source stack, set through the card registry, removed on drop / cancel); the overlay content is built once at drag start (`dnd/dragPreview.tsx`, no store hooks).
- 2026-10-23 (human): stack drag redesigned (#57): the stack drag icon (`SliceHandle`), the stack-mode toggle (`StackModeToggle`, `boardUi.stackMode`) and the stack draggable path are removed; `dnd/BoardDnd.tsx` picks up the slice when a card drag stays over its own stack for `STACK_PICKUP_MS` (0.8 s; one timeout, `data-picking` progress ring in `game.css`), then swaps payload, overlay and ghosts. E2E: immediate top-card drag moves one card, held top card moves the whole stack (overlay 1 → N images), held lower card moves its slice.
- 2026-10-23 (human): memory bar restyled per legacy — old code read (permission granted): `legacy/frontend/src/components/game/MemoryBar.tsx`. It told us: 21 round buttons, small 3.75 % / big (10, 0, 10) 5.25 % of the bar width with `space-between`, digits `cardWidth / 2.675` (× 1.3 big) in "alarm clock" bold with per-glyph translate + skew nudges, text shadow on my side only, background black .65 (.75 for the current value), per state colour / border (2 px lit, 1 px on hover) / drop shadow / inset shadow, hover brightness + contrast 1.2 and a wider inset glow. Ported to `MemoryBar` in `zones/Controls.tsx` with `--mem-*` variables per state; diameter 0.26 × card width (big 1.4×, fits the 40 px control row), shrinking with the bar's container width on phones (floor 14 px; at 390 px the 21 buttons fit in one row, the bar scrolls horizontally only below that). Font: `@font-face 'Alarm Clock'` in `tokens.css`, theme token `--font-alarm`. Asset copied verbatim, renamed only (no space in URLs): `legacy/frontend/src/assets/fonts/alarm clock.ttf` → `frontend/public/fonts/alarm-clock.ttf`. Divergence #48 resolved. E2E: one row of 21 at 1920 and 390, digit font "Alarm Clock" loaded, click sets the value; screenshots `memory-bar-1920.png` / `memory-bar-390.png`.
- 2026-10-23 (human): the hands no longer scroll. Like the security row, every slot but the last is one card + 6 px wide and may shrink (`HAND_SLOT` in `zones/Hand.tsx`, also used by the mirrored `OpponentHand`); once the cell is full the slots shrink equally, each card overflows under the next one and the last card stays fully visible. Hover lifts a card by z-index only; the insert index still follows the pointer x over the slot centres. `.hand-scroll` removed. E2E: 15 hand cards at 390 and 1920 → `scrollWidth == clientWidth`, every card inside the cell, the last card topmost at all four corners (the solo opponent's hand stays empty, so the mirrored hand has no e2e case).
- 2026-10-23 (human): reveal flight centred on the board container (`[data-testid="game-board"]`, the card details column ignored), timings per source via `boardUi.revealing = { uid, source }` (set from the action type: `securityTopToReveal` → security, everything else → deck): deck flip 700 ms + flight 450 ms (≈ 1.15 s, was 1.45 s), security flip 1000 ms + linger 500 ms + flight 450 ms (≈ 1.95 s). The security APNG left the top security card and plays behind the big card of a security reveal (2.6 × the card width so the shield frames it; #49 revised). E2E: overlay centre = board centre ±2 px with the details column visible, APNG only in a security reveal overlay, measured overlay lifetimes deck ≈ 1.2 s vs security ≈ 2.0 s (≥ 0.5 s apart), none on the pile.
- 2026-10-23 (human): constant stack fan — the count-based tightening (`data-fan` tiers 0.82 → 0.95) is gone from `game.css`, `StackView` and the drag preview; in the battle areas (both halves) every card above the bottom one shows 18 % of the card height at any stack size. Addendum (human, same day): the battle cells scroll on both axes instead of clipping — the stacks sit in an inner row (`battle-row` / `opp-battle-row`, `w-max min-w-full`, centred) that grows with its content; the own cell is a `column-reverse` flex box, so its scroll origin is the bottom, the stacks stay bottom-anchored and tall fans extend upward into scrollable space (the opponent's row hangs from the top and scrolls downward). Stack boxes keep their natural height. Correction (human, same day): breeding (own and opponent, `.fan-fit` size container) still tightens — `--fan-step` = min(18 % of the card height, (cell height − card height) / (n − 1)), so the stack always fits the cell without scrolling; overflow there stays visible only for the tilt. E2E: 3- and 9-card battle stacks have equal offsets and aligned bottoms; with the 9-card stack the battle cell's box is unchanged, `scrollHeight > clientHeight`, and after scrolling up the top card and its DP badge are fully visible; 9 breeding cards lie inside the cell with a smaller offset (no scroll).
- 2026-10-24 (human): memory bar buttons are uniform hexagons (points left / right, `clip-path: polygon(...)`, 1 px apart), 38 px high (control row − 2 px), no big / small distinction; every digit the same size, scaled to the button (`min(0.74 × height, 0.8 × width) − 2 px`, the − 2 px a human addendum), legacy colours / active highlight / hover / per-glyph skew kept. Because `clip-path` cuts borders, box shadows and outlines: the clipped button is filled with the border colour and a clipped `::before`, inset by the border width (1 px, 2 px lit, 1 px lit + hover), carries the dark face and the inset glow as a radial gradient; the outer glow, the hover brightness / contrast and the focus ring are `filter: drop-shadow` on an unclipped wrapper `span`. Widths compress with the bar's container (floor 14 px): one row at 390 px. E2E: 21 equal boxes, computed clip-path a polygon, neighbour gaps 1 ± 1 px, one font size; screenshots `memory-bar-1920.png` / `memory-bar-390.png`.

## Menu background: digital-bg — 2026-10-24

- `frontend/public/backgrounds/aurora-bg.jpg` replaced by `digital-bg.jpg` (provided by the human as PNG 1672×941, exported to JPEG q85, 416 KB). CSS reference in `index.css` updated. Divergences: none.
- 2026-10-24 (human): the ASCII wave blends into the background instead of painting over it — `mix-blend-mode: overlay` on the canvas (compared at 1920 on `/`: overlay 0.45 / 0.8 / 1.0, color-dodge 0.2 / 0.35, screen 0.3; overlay reads as a soft luminous shimmer in the image's own hues, color-dodge 0.35 still read as text), `MAX_ALPHA` 0.3 → 0.9 (the blend needs the opacity), `MAX_TINT` 0.35 → 0.2 (the hue comes from the blend), `will-change: transform` so the canvas stays on its own compositor layer. 30 fps cap, ≤ 0.5× DPR and the pauses unchanged; the perf smoke still reports 0 long tasks. E2E: computed `mix-blend-mode` is `overlay` (not `normal`), `will-change: transform`; screenshots `wave-home-1920-before.png` / `wave-home-1920-after.png`.
- 2026-10-24 (human feedback: overlay hid the wave too much): compared at 1920 on `/` (same crop): flat paint (old), overlay 1.0, soft-light 1.0, screen 0.3 / 0.5 / 0.7, screen 0.6 + 0.3 on a pale-blue base, plus-lighter 0.25 / 0.35, hard-light 0.5, luminosity 0.5. Chosen: `screen`, `MAX_ALPHA` 0.35, base colour pale blue `[214, 230, 255]` (was ghostwhite), `MAX_TINT` 0.5 (the human's live value) — visibly more than overlay, less than the old flat paint, the image's colour and lines show through. Blend mode and alpha are constants at the top of `AsciiWaveBackground.tsx` (`BLEND_MODE`, applied as the canvas' inline `mix-blend-mode`), the two runners-up (soft-light 1.0, plus-lighter 0.25) as commented one-liners. E2E checks `mix-blend-mode: screen`.
- 2026-10-24 (human): `/test` has no start screen any more — it opens on the empty board; the page bar holds a deck `GlassSelect` (optgroups "My decks" then "Starter decks"; default = the first playable own deck, else the first starter; incomplete decks are listed disabled with "(incomplete)", as the old ready chip "Must be full to play") left of "New game" (`features/game/TestDeckControls.tsx`). Card data loads only when a game starts: `useCards({ enabled })` (the board's card-details panel / dialog pass `cardsEnabled` = a game is running) and `loadCardIndex` (`ensureQueryData` of the same query) in the start handler. Picking a deck while idle or "New game" starts a game with the selection; picking another deck mid-game asks "Start a new game?" (Cancel keeps game and selection). Mobile: the select is 7.5 rem wide (truncated names), "New game" icon-only below `sm`. `StartScreen.tsx` removed; the e2e fixture `startGame` picks the deck in the header. `GlassDialog` fix found on the way: the native `close` event is queued, so after a quick close → reopen it arrived while the dialog was open again and closed the new one; `onClose` now ignores a `close` event while the dialog is open. E2E: no `/api/cards` request before a deck starts, optgroup order, default own deck, confirm dialog (Cancel / Start), no own decks → first starter, 390 px fit (title ends before the select).
- 2026-10-24 (human corrections): `/test` starts the default deck by itself as soon as both deck lists are known (first playable own deck, else the first starter; the cards request follows the deck choice, never precedes the lists); switching decks mid-game asks "Start a new game?". The pinned page bar (game shell only) is full width: back button and title at the left edge, the deck select (`PageBar center`) in the middle, "New game" at the right edge; other pages keep the centred title. `TestDeckControls` became `TestPageBar` (renders the PageBar itself); the dev hook exposes `getSession` for the e2e fixture. Home tile "Test" uses `faVial` instead of `faDumbbell`. E2E: request order (deck lists → cards), default deck running, confirm on switch, bar layout at 1920 and 390, vial icon.
- 2026-10-24 (human): the `/test` deck choice is a standalone glass dropdown instead of the native select — new molecule `molecules/GlassDropdown.tsx` (dumb: `groups { label, options { value, label, disabled? } }`, `value`, `onChange`, `label`, `className`): trigger pill in the `GlassInput` look (glass gradient + border + top glare, no own backdrop blur since it sits on the glass bar) with the current label and `faChevronDown` / `faChevronUp` while open; popover = `GlassPanel` in a Floating UI portal (`offset` / `flip` / `shift` / `size`: at least the trigger's width, at most 384 px or the available height, scrolls inside), headed groups (`role="group"` + heading), options with hover / active / selected (check icon) / disabled states. Floating UI interactions as in `GlassMenu`: `useClick`, `useDismiss` (Escape, outside click), `useRole('listbox')` (trigger = `combobox` with `aria-expanded`), `useListNavigation` (arrows, loop, disabled skipped, starts on the selected option), `useTypeahead`; focus returns to the trigger. Forms (deck editor) keep the native `GlassSelect`. E2E: trigger text + chevron down, open → chevron up + listbox with both group headings and the selected option, Escape closes (focus back), keyboard ArrowDown + Enter and mouse pick → "Start a new game?" (Cancel / Start → the game restarts with the starter), outside click closes, popover inside the viewport at 390 px; screenshots `test-header-{1920,390}.png`, `test-dropdown-open-{1920,390}.png`.
- 2026-10-24 (human): no "Start a new game?" confirmation on `/test` any more — choosing another deck in the page bar restarts the game with it at once, like "New game" (dialog code removed from `TestPageBar`; the `GlassDialog` stale-close fix stays). E2E: keyboard and mouse picks restart directly, no dialog.
- 2026-10-24 (human): the mulligan prompt is a required-decision dialog — `features/game/MulliganDialog.tsx` (inside `.game-board`, so the cards take the board's card size): during boot stage MULLIGAN a modal `GlassDialog` "Keep this hand?" shows the dealt 5 cards face up (clones, `register={false}`; slots overlap like the hand when narrow), buttons "Mulligan" (reshuffle + redeal, existing relay flow, one decision per player) and "Keep"; it closes when the boot stage moves on. `GlassDialog` gained `dismissible={false}`: no close button, `cancel` (Escape) prevented, backdrop clicks ignored, a forced browser close reopens it; the header stays left without the close button. The control-row `MulliganPrompt` is removed. E2E: 5 face-up images, Escape ×2 / backdrop do not close, Keep keeps the dealt uids, Mulligan → 5 new hand cards and no second prompt, 390 px fit; screenshots `mulligan-1920.png` / `mulligan-390.png`.
- 2026-10-24 (human addendum): in-game dialogs block only the playground. `GlassDialog` gained `container`: instead of a top-layer `<dialog showModal>` it renders an `aria-modal` overlay via portal into that element (`absolute inset-0`, `bg-black/50` only over it, pointer blocking, focus trap with initial focus and focus return, Escape / backdrop per `dismissible`) and sets `inert` on the element's other children while open (counted per container). `Board` exposes its `.game-board` element through `BoardDialogHost` (`features/game/boardDialogHost.ts`); mulligan, card lists (stack / trash / security), token picker, modifiers and log use it. The pinned header and the card-details column stay usable — hovering a dialog card updates the column through the existing `hoverStore` bridge. App dialogs (delete deck, import / export, mobile card details) keep the viewport `<dialog>`. E2E: backdrop box = board box, board controls inert and covered, hover → details column, details column clickable, "New game" works with the mulligan open, token dialog scoped and closed by Escape; screenshot `mulligan-scoped-1920.png`.
- 2026-10-24 (human): mulligan dialog cards are buttons — a click selects the card in `cardSelectionStore` (sticky details like a board card; on mobile the details dialog opens as elsewhere); the card row has 8 px padding. E2E: click → the details column keeps the card after the pointer leaves; row padding 8 px.
- 2026-10-24 (human): while the mulligan dialog is open (boot stage 2) the board hand is hidden — `data-mulligan` on the hand zone, `visibility: hidden` for its children (zone-level, no per-card state); it shows again after the decision. E2E: no visible hand image during the dialog, five after "Keep".
- 2026-10-24 (human): the control-row "Token" button (legacy TokenButton) is gone; the own battle area (empty space, `data-menu="battle"` on its drop zone) has a context menu "Place Token" (`faCircleDot`, disabled until the game runs) that opens the board-scoped token picker; stacks keep their field menu, the opponent battle area has none. E2E: no token button, right-click empty battle space → Place Token → picker → token stack; stack and opponent area menus unchanged.
- 2026-10-24 (human): board layout — the avatar cell has no tile any more (sprite + small name in a fixed-height box; the own sprite mirrored with `-scale-x-100`, the opponent's icon not); the deck tools (reveal top / top → trash / top → security) left the right column and are a narrow vertical column (`--tools-w` 22 / 24 / 28 px) in the bottom row between hand and deck (grid areas `egg security hand tools deck`, mirrored `deck tools hand security egg` with an empty tools column on the opponent half), so the right column above the deck is reveal + trash and the reveal cell grew: 1920×1080 128 → 158 px, 1600×900 66 → 96, 1366×768 56 → 86, 390×844 59 → 89. E2E: tools between hand and deck with stacked buttons, avatar without border / background / padding, own sprite `scale: -1 1`, reveal ≥ before + 25 px at the reference sizes, opponent tools column between deck and hand; no page scroll.
- 2026-10-24 (human): reveal carousel controls are flat full-height strips (no glass chrome) at the left / right edge of the cell beside the card, chevron vertically centred, white/55 → white with a subtle `bg-white/10` on hover; the count stays small at the bottom centre. A drag out of the reveal carousel previews at the board card size (`--card-w` / `--card-h` of `.game-board`) instead of the carousel's scaled card. E2E (1366×768, scaled reveal card): strips left / right of the card, cell height ± 2 px, chevron centred, flat; overlay size = hand card size ± 1 px; screenshot `reveal-arrows-1366.png`.
- 2026-10-24 (human revision): compact landscape mode (ADR-041, divergence #58) — `@custom-variant compact (@media (max-height: 449px))` in `index.css` + `state/compact.ts` (`useCompact`). Page bar (pinned): `data-compact` → fixed, `-translate-y-full` until revealed; 16 px handle (`aria-expanded`, tap / swipe down with pointer capture; tap outside the bar or its popovers / swipe up hides). `TestPage` main: `h-dvh`, 4 px padding. Opponent half: `OpponentStrip` in `zones/OpponentZones.tsx` (`--card-w: 28px` / `--card-h: 39px` override). Control row 30 px, memory `--mem-h: 28px`, compact phase indicator. Own half: compact grid `left battle right / sheet sheet right` (45 px peek row); the bottom row is wrapped in `PeekSheet` (`display: contents` normally, a translatable sheet in compact; `boardUi.sheetOpen`; `BoardDnd` expands it for drags out of hand / security and collapses on drop). Trash stays in the right column under reveal (the sheet does not span it), so trash drops work while the sheet is open. Measured at 667×375: opponent strip 55 px, control row 30, own half 274 (battle 225, visible peek 45 + 4 padding), no page scroll. E2E (`compact landscape 667×375`): no scroll, hidden header + handle tap / swipe, strip ≤ 60, battle ≥ 200, reveal right of battle, peek ≈ 45, tap expands / outside collapses, hand → battle drag with the sheet open during the drag, battle → trash, deck draw and security reveal from the peeking row; screenshots `compact-667x375-{collapsed,sheet,header}.png`. Other sizes unchanged (full suite).
- 2026-10-24 (human correction, compact mode): the opponent is no longer a counter strip (`OpponentStrip` removed) — the full mirrored `PlayerHalf` stays (all zones, normal card size) inside a wrapper (`data-testid="opp-perspective"`, `display: contents` outside compact) that reserves `--opp-projected: 167px` with `perspective: 900px`; the half sits at the wrapper's bottom with its natural 299 px and is tilted `rotateX(var(--opp-tilt))` around its bottom edge (`origin-bottom`, `backface-visibility: hidden`, `will-change: transform`, dark gradient on the far edge). Angle sweep at 667×375 (projected height): 45° 185.5, 50° 170.3, 51° 166.6, 52° 161.5, 55° 150.9, 60° 132.9 → 51° (smallest ≤ 170). Result: opponent 166.7 px, control row 30, own half 162 (battle 113, peek 45), no page scroll. Portrait 390×844 not tilted (both halves 299 px already fit, board bottom 836 / 844; a tilt would free ~110 px the fixed own rows cannot use and shrink the 61 px opponent cards further). E2E: computed transform is a pure X rotation (matrix3d, m11 = 1, m22 = m33 = cos θ < 0.9, m23 = sin θ), projected height ≤ 170, all eight opponent zones visible, own half `transform: none`, battle ≥ 100.
- 2026-10-24 (human): phones (< md, portrait and compact landscape) have no deck tools column any more (both halves): 4-column grids below md (`deck hand security egg` / `egg security hand deck`), the tools cell `max-md:hidden compact:hidden`, the hand takes the width; reveal top / top → trash / top → security stay in the deck context menu (already there). Desktop / tablet keep the column. E2E: at 390×844 and 667×375 no tools, hand ≤ 8 px from the deck, deck menu (long-press / right-click) has the three actions; the layout helpers check the tools column from md only. Also adapted `decks.spec` to the starter data change (Gallantmon egg sleeve now `gigimon`): sleeve URLs are derived from `STARTER_DECKS`.
- 2026-10-25 (bug, human): the pull-out header was blocked by dialogs on phones. Root cause: (1) the compact page bar sat at `z-40` below board-scoped dialog overlays (`z-50`), and the board starts under the 16 px handle, so the overlay covered handle and revealed bar; (2) the mobile card-details dialog was a top-layer `showModal`, which makes everything outside it — the header too — inert. Fix: compact page bar `z-[55]` (deck dropdown popover `z-[60]` so it stays above the bar); on the game page the card-details dialog is board-scoped (`CardDetailsDialog container`), and scoped overlays are size containers exposing `--dialog-content-max` so the details box fits the low compact board. E2E at 667×375 and 390×844: with the mulligan open the handle reveals the bar, "New game" and the deck dropdown work; with the card-details dialog open the header is not inert and "New game" works (counter-check: the 667 case fails with the old `z-40`).
- 2026-10-25 (human): LAN dev — the dev frontend is reachable from a phone through ONE origin (Vite at the LAN IP, e.g. http://192.168.178.162:5173): `npm run dev:frontend:lan` (root) → `dev:lan` (frontend: `vite --configLoader runner --host --mode lan`, strictPort 5173 unchanged). `frontend/.env.lan` (gitignored, documented in `.env.example`) sets `VITE_API_URL=` and `VITE_WS_URL=` empty: all fetches are already `${VITE_API_URL}/api/…` (relative when empty, incl. the Discord login redirect in `data/auth.ts`), and `colyseus/adapter.ts` falls back to `ws(s)://${location.host}`. Vite proxy (`vite.config.ts`): `/api`, `/matchmake` (Colyseus matchmaking, HTTP POST) and the Colyseus 0.18 room socket path `/<processId>/<roomId>?…` (SDK `buildEndpoint`) via the regex key `^/[\w-]+/[\w-]+(\?.*)?$` with `ws: true` and a `bypass` that proxies only WebSocket upgrades (plain HTTP like the SPA route `/decks/d1` stays with Vite; the HMR socket `/?token=…` never matches). Checked through the running dev server: `/api/me` 401, `/matchmake/joinOrCreate/presence` POST 401 (same as the backend), `/decks/d1` 200 HTML, a WebSocket upgrade on `/abc123def/xyz789uvw` → 101. Not checked at the LAN IP: port 5173 is held by the human's own Vite (bound to `[::1]` only), not stopped. 🛑 Discord login from the phone needs backend settings that are a human step (not touched): `BACKEND_ORIGIN` / `FRONTEND_ORIGIN` at the LAN origin and that redirect URI registered in the Discord app; a session cookie set via localhost does not carry over to the LAN IP.
- 2026-10-25 (bug, human): `/test` on a phone via http://<LAN-IP> showed "Card data is unavailable" — `crypto.randomUUID` exists only in secure contexts and `localRelay.ts` used it for card uids and token / indicator ids; the start handler turned every error into the cards message. Fix: `frontend/src/lib/uuid.ts` `randomId()` (`crypto.randomUUID` when present, else an RFC 4122 v4 from `crypto.getRandomValues` with version / variant bits; the only `randomUUID` uses in the frontend were the three in `localRelay`), `TestPageBar.start()` shows "Card data is unavailable" only for `CardsUnavailable`, otherwise "Could not start the game", and logs the real error. Tests: Vitest `tests/unit/uuid.test.ts` (native path; fallback valid v4 and 1000 unique ids); e2e with an init script deleting `crypto.randomUUID` → the game starts, 5 hand cards after Keep (counter-check without the fix fails with "crypto.randomUUID is not a function").
- 2026-10-25 (human, compact mode): break at 550 px instead of 450 (`(max-height: 549px)` in `index.css`, `state/compact.ts`, `game.css`; e2e `h < 550`). The own field (left column, battle, reveal / trash) is tilted like the opponent half — both back about their bottom edges by one shared angle, one 3D table seen from the own seat (`OwnField` in `PlayerHalf.tsx`, perspective origin on the pivot edge). `useTableTilt` (`tableTilt.ts`, ResizeObserver, unit-tested solver) picks the angle at which both fields fill the free height and sets `--table-tilt` / `--opp-projected` on the board (≈ 47° at 667×375, ≈ 16° at 1024×520, flatter toward 550). The own bottom row stays flat and permanently clipped to a 45 px peek; the peek sheet's expansion is gone (no tap / swipe / drag-out expansion, `boardUi.sheetOpen` and the `BoardDnd` wiring removed). Its window is `overflow: clip` instead of the old half grid's `overflow: hidden` (no scroll container, so focus / scroll-into-view can never shift the row). E2E: compact table at 667×375 and 1024×520 (same tilt matrix on both fields, bottom row 45 px peek, no scroll), bottom row never moves on tap / swipe / drag, drops + hold pick-up on the tilted field; unit `tableTilt.test.ts`.
- 2026-10-25 (human): the game board's Log button is hidden for now — `Board.tsx` no longer renders `LogButton` (control row wrapper removed). The log itself stays intact: store `log` recording, `LogButton` in `zones/Controls.tsx`, the log dialog / `LogList` in `menus/BoardDialogs.tsx` and `boardUi.logOpen` (currently unreachable, re-add by rendering `<LogButton />`). E2E `game-test.spec` now checks the log lines via the dev hook's store state instead of clicking the button.
- 2026-10-25 (fix): frontend typecheck failed with 67 errors since the compact table tilt. Root cause: `tests/unit/tableTilt.test.ts` imported `tableTilt.ts` into the Node test project (`tsconfig.node.json`, lib ES2023 without DOM); that module imports `react`, which loaded `@types/react/global.d.ts` — its empty global DOM stubs (`interface HTMLElement {}`, `SVGElement {}` …) replaced the unresolved (lenient) DOM names in Playwright's `locator.evaluate` signatures, so every e2e `el.getBoundingClientRect()` etc. became an error, and `tableTilt.ts` / `useMediaQuery.ts` themselves were type-checked without DOM. Fix: the pure solver (`projectedHeight`, `solveTableTilt`) moved to the React- and DOM-free `features/game/tableTiltMath.ts`, which the unit test imports; `tableTilt.ts` keeps only the hook. Typecheck 0 errors, Vitest green.
- 2026-10-25 (human, compact mode revision 2): no control row between the fields below 550 px height. `Board.tsx`: the row is `compact:contents`; the board gets `--table-side` (30 px) side padding, `justify-end` (only the 45 px peek row stays in flow). `zones/Controls.tsx`: `MemoryBar` is an absolute size-container column on the left (`flex-col-reverse`: own 10 … 1 at the bottom, 0 middle, opponent's at the top; cell height `max(12px, min(24px, (100cqh − 20px) / 21))`), `PhaseIndicator` a vertical 26 px button (vertical-rl label) centred in the right column (`phase-column`), `UnsuspendAllButton` vertical, absolute `bottom-full` above the phase button (desktop / phone order unchanged via `order-2` / `md:order-1`). `PlayerHalf.tsx`: own half `compact:contents`; the opponent half and `own-field` are both absolute in the board and carry `--table-transform` (`perspective(900px) rotateX(--table-tilt)`, game.css) about the same point, so they form one continuous trapezoid (opponent wrapper `opp-perspective` and `own-perspective` removed; the own field's far-edge gradient dropped, the opponent's kept). `tableTilt.ts` / `tableTiltMath.ts`: one angle for the whole plane (`solveTableTilt(pivotHeight, planeHeight, p)`), `--opp-projected` gone. Measured: 667×375 33.4°, 844×390 29.1°, 1024×520 3.7°; 1366×768 desktop unchanged. Tests: unit `tableTilt.test.ts` (plane solver, continuous plane shorter than two separately tilted fields); e2e compact: same perspective matrix on both parts, opponent bottom meets the own field top at its projected width, memory column left (−10 top, 10 bottom, clicks set memory), vertical phase on the right, no control row box; new test: UNSUSPEND ALL vertical right above the phase button, phase button does not move when it appears / disappears. Full e2e 144/144, Vitest 41/41, typecheck 0.
- 2026-10-25 (human, layout + phones; divergence #59, ADR-042): **Reveal overlay** — `RevealArea` (cell, drop zone, carousel, prev / next / count) removed; new `zones/RevealOverlay.tsx` (absolute in `.game-board`, `top-1/2` centred, `z-40`, `pointer-events-none`, mounted only while a seat reveals; testids `reveal` / `opp-reveal`), `RevealCards` (`Piles.tsx`, `HAND_SLOT` overlap, `invisible` while the flight lands) and `OpponentReveal` (read-only row). `dragPreview` lost the reveal size special case; `game.css` lost `--board-card-h` and `.reveal-scroll`. `RevealFlight`: `compact:w-[min(28vw,187px)]` (⅓ smaller). **Avatar / breeding** — `PlayerHalf`: left column = breeding only (battle-area height), right column = avatar cell (`flex-1`) + trash; `PlayerBadge` = sprite only, `absolute inset-0`, `size-full object-contain`, not mirrored; `OpponentAvatar` = icon sized `min(70cqh,70cqw)` in a size container, `-scale-x-100`, no name. **Phones** — `Board` `useDocumentLock` → `html[data-game-lock]` (index.css lock); `TestPage` main fixed to `100dvh − bar` with `overflow-y-auto overscroll-contain` at every non-compact size; `BoardCard` `touch-none` (was `touch-manipulation`). E2E `game-test.spec`: layout helpers (9 cells, avatar right / breeding full height, sprite not mirrored and filling its cell, opponent icon mirrored, no names), reveal flight → two cards side by side centred over the control row, new "reveal overlay" tests (no chrome, pointer-through, drag out at board size, unmounts when empty; opponent reveal via the dev store), new 390×844 test (document lock, `touch-action: none`, CDP touch hold-drag hand → battle, unlock after leaving), compact tests use the avatar cell. Typecheck 0, Vitest 555 + 104 + 41, Playwright 146 passed.
