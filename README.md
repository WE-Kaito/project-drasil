# Drasil

A browser-based, fan-made **manual simulator** for the Digimon Card Game, usable on the web and as an installable PWA. Players log in with Discord, build decks and play each other online. The server never enforces game rules; the players do, supported by quality-of-life automations.

**Stack:** TypeScript monorepo (npm workspaces `shared/`, `backend/`, `frontend/`) · React + Vite + Tailwind · Hono + Colyseus · Postgres (Neon) + Drizzle · Discord OAuth2.

## Prerequisites

- Node **26** (see `.nvmrc`) and npm
- A Postgres database. Neon is recommended, any Postgres works. Use your own database, not a shared one.
- A Discord application ([developer portal](https://discord.com/developers/applications)) with the OAuth2 redirect `http://localhost:3000/api/auth/callback/discord`

## Setup

```sh
npm install                       # one lockfile at the root, never inside a workspace
```

Create `backend/.env`. `.env.example` lists every variable.

```sh
PORT=3000
BACKEND_ORIGIN=http://localhost:3000
FRONTEND_ORIGIN=http://localhost:5173
DATABASE_URL=postgres://…          # pooled connection string
DATABASE_URL_UNPOOLED=postgres://… # direct connection string (migrations)
DISCORD_CLIENT_ID=…
DISCORD_CLIENT_SECRET=…
ADMIN_DISCORD_IDS=                 # optional, comma-separated Discord user IDs
```

Create `frontend/.env.local`:

```sh
VITE_API_URL=http://localhost:3000
VITE_WS_URL=ws://localhost:3000
```

Create the tables:

```sh
npm run db:migrate -w backend
```

## Run

```sh
npm run dev:backend    # http://localhost:3000 (REST + WebSocket, GET /health)
npm run dev:frontend   # http://localhost:5173
```

The `/test` page starts a solo game against a built-in solo opponent, so you don't need a second account.

## Tests and checks

```sh
npm test                                # Vitest in all workspaces
npm run typecheck
npx playwright install chromium         # once
npm run test:e2e -w frontend            # Playwright (starts its own Vite on :5179)
npm run format                          # Prettier, run from the root only
```

## Layout

| Path        | Content                                                                  |
| ----------- | ------------------------------------------------------------------------ |
| `shared/`   | Game state types and the pure reducer `applyAction(state, action)`       |
| `backend/`  | Hono REST + Colyseus rooms in one process; Drizzle schema and migrations |
| `frontend/` | React app, Zustand stores, the Colyseus adapter                          |
| `docs/`     | ADRs, deployment notes, behaviour notes                                  |

Contributor rules (architecture, styling, tests) are in [`CLAUDE.md`](CLAUDE.md). Deployment is in [`docs/deployment.md`](docs/deployment.md).
