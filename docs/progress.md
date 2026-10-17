# Progress

## Foundations

- [x] F1
- [x] F2 — monorepo skeleton
- [x] F3 — frontend base (Tailwind v4, React Compiler, Lightswind glass atoms, tokens, Font Awesome)
- [ ] F4
- [ ] F5 — process + /health + PresenceRoom done, GameRoom pending F4
- [ ] F6 — Neon + Drizzle: schema and migration `0000_auth_tables` committed (regenerated for Arctic, 2026-10-17); **applying to Neon blocked** (database still holds tables from the reverted earlier attempt, see migration notes)
- [x] F7 — Arctic + own sessions (Discord, scope `identify`), `/api/auth/*`, `/api/me`, login/logout UI. Migration `0000_auth_tables` (`users`, `sessions`) regenerated but **not yet applied**: Neon still holds old tables, human decision pending
- [ ] F8
- [ ] F9

## Features

- [x] /login + gated home (2026-10-17) — end-to-end Discord login untested until the F6 migration is applied
- [x] app shell (header, avatar, logout, bell placeholder), home nav tiles, /decks + /training placeholders, /lobby with live presence (2026-10-17)
