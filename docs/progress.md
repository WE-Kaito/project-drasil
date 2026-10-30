# Progress

## Foundations

- [x] F1
- [x] F2 — monorepo skeleton
- [x] F3 — frontend base (Tailwind v4, React Compiler, Lightswind glass atoms, tokens, Font Awesome)
- [x] F4 — game reducer: `applyAction` + automations + token catalog in `shared/`, 291 reducer tests (2026-10-20); divergences #27, #28, #32–#36 approved, #37 fixed with approval (2026-10-21)
- [ ] F5 — process + /health + PresenceRoom done, GameRoom pending (F4 reducer ready)
- [x] F6 — Neon + Drizzle: schema and migration `0000_auth_tables` committed (regenerated for Arctic) and applied to Neon by the human (2026-10-17)
- [x] F7 — Arctic + own sessions (Discord, scope `identify`), `/api/auth/*`, `/api/me`, login/logout UI. Migration `0000_auth_tables` (`users`, `sessions`) applied
- [ ] F8 — deploy pipeline prepared (2026-10-29): `deploy.yml` (on-demand, branch/tag, target), `frontend/vercel.json`, backend production install fixes, `docs/deployment.md`; Node 26 LTS (ADR-054); human steps (Railway, Vercel, GitHub Environment; production reuses the existing Neon DB for now) done by the human 2026-10-29, first run pending; production on platform URLs with the interim Vercel `/api` proxy (ADR-055), custom domain at the user-facing release
- [ ] F9

## Features

- [x] /login + gated home (2026-10-17) — migration applied; end-to-end Discord login can be clicked through by the human
- [x] app shell (header, avatar, logout, bell placeholder), home nav tiles, /decks + /training placeholders, /lobby with live presence (2026-10-17) — live presence path ready for a manual click-through by the human
- [x] single glass layer: header is the only blur, content surfaces tint-only (2026-10-17)
- [x] D10 — ASCII wave background in Digicode on every page, `hoverStore` (2026-10-17)
- [x] backend crash guards: pg pool `error` listener + 30 s idle timeout, Hono `onError`/`notFound`, process guards (2026-10-17)
- [x] /profile: editable display name, sprite avatar picker (131 avatars), header link with pen overlay, `PATCH /api/me`, presence rename, default avatar `pteromon` (2026-10-18) — migrations `0001_profile` + `0002_default_avatar` generated, NOT applied yet (orchestrator)

- [x] /decks: card data pipeline (`GET /api/cards`, upstream sync with 24 h rule), starter deck registry, read-only deck panel, own/starter view toggle (2026-10-18) — migration `0003_cards` generated, NOT applied yet (orchestrator)
- [x] /decks/:id: view-only deck details (stats bar, sorted stacks) + card details panel / mobile dialog, `GET /api/decks[/:id]`, own decks listed on /decks (2026-10-18) — migration `0004_decks` generated, NOT applied yet (orchestrator); divergences #2 (ext.), #4–#9 approved
- [x] /decks/:id: resizable image/details split column in the desktop card details (5px glass frame, split persisted in localStorage) (2026-10-19)
- [x] deck editor: `/decks/new` + own decks editable (card search, +/− stacks, copy-limit glow, cover/sleeve pickers, save/delete, 32-deck quota, draft on /decks/new), `/decks` card-free via stored statistics and `/api/decks/starters` (2026-10-20) — migration `0005_deck_statistics` generated, NOT applied yet (orchestrator); divergences #15–#24 approved

- [x] board core: single-player test board `/test` (local relay, per-zone game store, dnd-kit board, context menus, dialogs, log, indicator layer) (2026-10-20; layout revised to the human's 3-row sketch 2026-10-21) — divergences #38–#52 decided, #53 rejected, #55 approved, #54 / #56 await approval (2026-10-21); mirrored opponent half as a read-only dummy; no multiplayer yet
- [x] game log + chat (2026-10-26): structured log (`shared` `describeAction`, hoverable card chips with floating preview, hidden cards never named), chat channel (`GameRoom` chat with room tests, local relay echo), collapsible side columns with pull tabs at every desktop width that push the board (defaults by width, remembered per side; revised 2026-10-27; details forced hidden below 1180 px, ≈ 1405 px with log / chat open), viewer-aware hidden cards, compact corner buttons + bottom sheets — divergence #67 approved, ADR-045 / ADR-046; `GameRoom` not registered in `server.ts` yet (F4)
- [x] wide screens (2026-10-30): above 1920 px both game side columns are pinned open without tabs, log / chat as wide as the card details, the board fills the gap between them, page capped at 2560 px including the columns (ADR-046 revision 3)
- [x] big-screen card tier (2026-10-30): above 1920 px wide 100×140 cards from 1080 px high and 112×157 from 1200 px high (ADR-040 revision 6)
- [x] compact landscape side tabs (2026-10-30): page bar as a top-right side tab, log tab below it at the right edge, chat as a near-full-screen bottom drawer opened only by dragging its handle (bottom-left, below the egg deck) upwards (ADR-057 + revision 2, divergence #67 revisions)
- [x] highlight / animation timers (2026-10-27): re-trigger restarts the clear timer (shared `timedClearFor`, keyed per card + kind) and the beam / target glow; timed clears are card + kind targeted; reveal flights keyed per reveal — divergence #69 approved, ADR-047
- [x] attack / effect arrows (2026-10-27): "Attack…" / "Use effect on…" on own battle-area top cards → targeting mode (crosshair cursors, marked targets, Esc / right-click / tap-elsewhere / × cancel), indicator to a card or a whole zone (`zone:<seat>:<zone>` markers), red / blue source beam + target ring derived from indicators — divergences #70 / #71, ADR-048–050; "Target Card" (target highlight, #44 arrow, stack glow) removed (#71)
- [x] compact hand never scrolls the screen (2026-10-27): `overflow: clip` on the compact `main` and the locked body, dialogs / sheets focus with `preventScroll` — divergence #72
- [x] sound effects (2026-10-28): legacy SFX (24 files, legacy volumes) from applied actions via `soundForAction` (own + opponent rules), UI clicks (back, logout, home tiles, pickers, deck open, deck editor add / remove), SFX on/off switch (default on since 2026-10-29, #76; remembered) in the test page bar and the app header, Web Audio, silent start burst, Playwright records instead of playing — radio not ported (#73 approved), #74 approved for now, #75 partly approved (2026-10-29 rules), #76 approved, ADR-051; human sound rules 2026-10-29 applied (security reveal, trash, suspend, modifiers, card-to-hand, central button click outside the board → `button-press-new`, memory plus / minus per viewer)
- [x] choose mode in the card-list dialogs (2026-10-29): trash and stack dialogs multi-select ("Move cards…", numbered badges, footer bar Hand / BA / Deck / SS / Trash / Flip, dialog closes after a batch, Esc leaves choose mode first; in-dialog card menus: stack Activate Effect / Target Card / Flip Card, trash Activate Effect / Target Card — Target Card restored for the dialogs only, #71 revised) → one `moveCards` / `flipCards` per batch, one log line, one sound — divergence #77, ADR-052
- [x] installable PWA (2026-10-29): `vite-plugin-pwa` 2.0.0, manifest (standalone, dark), placeholder icons in `frontend/public/pwa/` (to be replaced by the real logo, same file names), app-shell precache (19 entries, ≈ 2.0 MB), CacheFirst for public media and card images, `/api` / `/matchmake` never cached, "New version available" toast (prompt update), no worker in `vite dev`, Vercel no-cache headers for `sw.js` / `workbox-*.js` / manifest — ADR-056
- [x] modifier dialogs (2026-10-30): battle-area background menu "Set Modifiers…" (DP / security attack added, markers Leave / Mark / Unmark on every eligible top card, one `modifyBattleArea`, one log line, one sound; plus "Clear Modifiers" for all, `clearBattleAreaModifiers`; #78, ADR-058); the single-card dialog no longer offers keyword tags the card already shows by itself (#79); stepper buttons no longer submit the form

## Perf gates

- [ ] Perf gate (D7): idle shell with wave + glass — NOT measured yet, human to measure in DevTools 6× CPU, desktop + mobile viewport
- Perf gate (D7), board hover / indicator part — automated (`frontend/tests/e2e/game-perf.spec.ts`, Playwright Chromium, Vite dev build, 1920×1080, CDP CPU throttling 6×, 2026-10-20): 50 battle-area stacks, pointer swept across every stack after one warm-up hover → isolated runs: 0 long tasks in 4 of 4 (budget 50 ms); inside the full suite it now runs as its own Playwright project after all other specs (parallel workers had pushed single tasks to 50–58 ms): 0 long tasks; `GameCard` render delta 0 during the sweep, 0 after adding an indicator, 0 after an effect highlight (border beam, 2026-10-26) and 0 with 0 long tasks while sweeping the log entries (log card chips, 2026-10-26); dragging sets the wave canvas `data-paused="true"`. One cold run without the warm-up showed a single 70 ms task (first mount of the card details panel on a cold dev server). Drag fps and idle CPU still to be measured by the human in DevTools.
