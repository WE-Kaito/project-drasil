# Progress

## Foundations

- [x] F1
- [x] F2 — monorepo skeleton
- [x] F3 — frontend base (Tailwind v4, React Compiler, Lightswind glass atoms, tokens, Font Awesome)
- [ ] F4
- [ ] F5 — process + /health + PresenceRoom done, GameRoom pending F4
- [x] F6 — Neon + Drizzle: schema and migration `0000_auth_tables` committed (regenerated for Arctic) and applied to Neon by the human (2026-10-17)
- [x] F7 — Arctic + own sessions (Discord, scope `identify`), `/api/auth/*`, `/api/me`, login/logout UI. Migration `0000_auth_tables` (`users`, `sessions`) applied
- [ ] F8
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

## Perf gates

- [ ] Perf gate (D7): idle shell with wave + glass — NOT measured yet, human to measure in DevTools 6× CPU, desktop + mobile viewport
