# Deployment

Production runs on two platforms: the frontend (static Vite build) on **Vercel**, the backend (Hono + Colyseus, one process, one port) on **Railway**, the database on **Neon**. Neither platform deploys on its own: every production deploy is a run of the GitHub Actions workflow `.github/workflows/deploy.yml` (ADR-053).

## The workflow

**Run it:** GitHub → repository → **Actions** → **deploy** (left list) → **Run workflow** (button on the right). The panel has two fields:

- **Use workflow from** — the branch or tag to deploy (GitHub's own ref dropdown; it has a _Branches_ and a _Tags_ tab). The run checks out exactly this ref.
- **What to deploy** — `both` (default), `frontend` or `backend`.

Caveat: GitHub only offers refs that contain `deploy.yml`. A tag created before this file was committed cannot be chosen; to deploy older code, branch from that tag and add the workflow file, or create a new tag.

**What it does:**

1. `verify` (always): checkout of the chosen ref, Node from `.nvmrc`, `npm ci`, `npm run typecheck`, `npm test` (Vitest in all workspaces; Playwright is not part of the gate). Nothing deploys if this fails.
2. `frontend → Vercel` (target `both` or `frontend`): writes `BACKEND_URL` into the `/api` proxy rewrite of `frontend/vercel.json` (interim, ADR-055; the job fails if `BACKEND_URL` is missing, not `https://<host>`, or the placeholder rewrite is missing), then `vercel pull --environment=production` (project settings and the Production environment variables), `VITE_API_URL= vercel build --prod` (empty `VITE_API_URL`: REST goes same-origin to `/api`), `vercel deploy --prebuilt --prod`. The build happens on the GitHub runner; Vercel only receives the finished output. The deployment URL appears in the run summary.
3. `backend → Railway` (target `both` or `backend`): `railway up --ci --service $RAILWAY_SERVICE` uploads the checked-out repo (files in `.gitignore` are skipped, so `legacy/`, `node_modules/` and every `.env` stay local), Railway builds it with Railpack, runs the pre-deploy migration and switches traffic once its `/health` check passes. Then the job polls `$BACKEND_URL/health` from outside (every 10 s, up to 5 minutes) until it answers 200.

Both deploy jobs use the GitHub Environment `production` (that is where the secrets live) and share the concurrency group `deploy-production`: a second run waits for the first instead of cancelling it. Frontend and backend deploy in parallel after `verify`.

In `--ci` mode the pinned Railway CLI streams the build logs and then **waits for the verdict of the deployment it just created**: exit 0 on `SUCCESS` (built, migrated, health check passed, traffic switched), exit 1 on `FAILED` / `CRASHED` (checked in the CLI source, `src/commands/up.rs` at `v5.69.0`). A failed build, migration or health check therefore fails the job, and Railway keeps the previous deployment running. The extra `$BACKEND_URL/health` poll confirms the public URL answers.

The CLI versions are pinned in the workflow's `env` block (`VERCEL_CLI`, `RAILWAY_CLI`); bump them there.

### GitHub secrets and variables (Environment `production`)

| Name                | Kind     | Value                                                                                                                               |
| ------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `VERCEL_TOKEN`      | secret   | Vercel access token                                                                                                                 |
| `VERCEL_ORG_ID`     | secret   | Vercel team id (or personal account id on Hobby), `team_…` / `…`                                                                    |
| `VERCEL_PROJECT_ID` | secret   | Vercel project id, `prj_…`                                                                                                          |
| `RAILWAY_TOKEN`     | secret   | Railway **project token** for the project's `production` environment                                                                |
| `RAILWAY_SERVICE`   | variable | name of the Railway backend service, e.g. `backend`                                                                                 |
| `BACKEND_URL`       | variable | public backend URL, `https://<service>.up.railway.app` (no path, no trailing slash); used for the `/api` proxy and the health check |

These are deploy credentials, not app environment variables; they never go into `.env.example`. The app variables (backend in Railway, `VITE_*` in Vercel) are listed in `.env.example`.

## What the repo already contains

- `.github/workflows/deploy.yml` — the workflow above.
- `frontend/vercel.json` — `git.deploymentEnabled: false` (Vercel never deploys from a Git push, even if the repo is connected); the interim `/api/:path*` proxy rewrite to `__DRASIL_BACKEND_URL__/api/:path*` (the workflow replaces the placeholder with `BACKEND_URL`; CDN caching of proxied responses off via `x-vercel-enable-rewrite-caching: 0`); and a rewrite of every other path that is not a file (`/:path((?!api/).*)`) to `/index.html`, so deep links of the React Router app (`/decks/<id>`, `/lobby`, `/test`) load on refresh. Static files win over the rewrite.
- `.nvmrc` (`26`) and `engines.node` `26` in the root `package.json` (Node 26 LTS, ADR-054) — CI (`setup-node`) reads `.nvmrc`, Railpack reads `engines.node` first; both resolve to the newest Node 26.x.
- `frontend/vercel.json` `installCommand: "cd .. && npm ci"` — without it `vercel build` installs only the `frontend` workspace from the Root Directory, and `tsc -b` fails on the root devDependencies (`@playwright/test`, `vitest`) used by the frontend test tsconfigs (first deploy run, 2026-10-29).
- Root `package.json` `start` script (`npm run start -w backend`) — Railpack refuses to prepare the build without a detectable start command at the repo root ("No start command detected"), even with a custom start command in the service settings (first deploy run, 2026-10-29).
- `backend/package.json` — `tsx` (production start) and `drizzle-kit` (pre-deploy migration) are runtime **dependencies** of the backend, so a production install without devDependencies still starts and migrates; `db:migrate` / `db:generate` use `node --env-file-if-exists=.env`, so they run on Railway, where there is no `.env` file.
- Backend: listens on `process.env.PORT` (`backend/src/env.ts`), `GET /health` → 200 (`backend/src/http/app.ts`), session cookie `HttpOnly`, `SameSite=Lax`, `Secure` when `NODE_ENV=production`, `Domain` from `COOKIE_DOMAIN` (`backend/src/auth/cookie.ts`), CORS with credentials for exactly `FRONTEND_ORIGIN` (Hono and Colyseus matchmaking).

There is **no `railway.json`**: Railway's Config as Code (`railway.json` / `railway.toml`) is deprecated, new services cannot opt into it and existing files stop being read on 2026-12-01 (Railway docs, _Infrastructure as Code_). The service settings are therefore set once in the Railway dashboard (step 4 below) and recorded here.

## PWA (installable app, ADR-056)

The frontend build emits `manifest.webmanifest`, `sw.js` and `workbox-<hash>.js` (vite-plugin-pwa). Online-only: the service worker precaches the app shell (JS, CSS, `index.html`, `public/fonts`, `public/pwa`, ≈ 2 MB) and caches static media / card images on first use; `/api/*` and Colyseus traffic are never cached, and navigations to `/api/*` always reach the network (the Vercel proxy).

- **Cache headers** (`frontend/vercel.json`): `/sw.js`, `/workbox-:hash.js` and `/manifest.webmanifest` are served with `Cache-Control: public, max-age=0, must-revalidate` (the manifest as `application/manifest+json`), so a deploy is seen on the next check. They are static files, so the SPA rewrite never touches them (checked with an offline `vercel build`). Hashed `/assets/*` keep Vercel's defaults.
- **How updates reach users:** after a deploy, an open tab finds the new worker on its next navigation / reload or the hourly check (while visible); the new worker waits and the app shows "New version available" with **Reload** (activates it and reloads) and **Later**. Nothing switches silently, so a running game is never reloaded behind the player's back. A tab closed and reopened later loads the new shell after one more start (the old worker serves the shell once, then the toast appears).
- **Icons are placeholders:** `frontend/public/pwa/icon-192.png` (192×192), `icon-512.png` (512×512), `maskable-512.png` (512×512, logo inside the central 80 % circle), `apple-touch-icon.png` (180×180, opaque) and `favicon.svg`. Replace them with the real logo **under the same file names and sizes**; nothing else needs to change (installed apps pick up new icons when the browser next refreshes the manifest, iOS only on re-adding to the Home Screen).
- **Check after a deploy:** DevTools → Application → Manifest (no errors, installable) and Service workers (`sw.js` activated); Network → `sw.js` response header `cache-control: public, max-age=0, must-revalidate`; Chrome / Edge offer "Install", iOS Safari → Share → "Add to Home Screen" opens standalone.

## Human step-by-step guide

Click paths marked _(approx.)_ follow the platforms' docs but could not be checked against the live dashboards; labels may differ slightly.

Until the user-facing release, production runs on the **platform URLs**: `https://<project>.vercel.app` (Vercel production domain) and `https://<service>.up.railway.app` (Railway). A custom domain comes later (section 7).

**Interim /api proxy (ADR-055, current setup).** The two platform URLs are different sites, so a cookie set by Railway would not be sent with the frontend's `fetch` (D12). Until the custom domain exists, Vercel forwards `https://<project>.vercel.app/api/*` to `https://<service>.up.railway.app/api/*`: the browser talks REST only to the Vercel origin, the `drasil_session` cookie is a host-only cookie of `<project>.vercel.app`, and login works. The Discord redirect and `BACKEND_ORIGIN` therefore use the **Vercel** URL. WebSockets cannot go through Vercel rewrites, so Colyseus (matchmaking + room sockets) connects directly to `wss://<service>.up.railway.app`; that path is authenticated by the session token from `/api/auth/token` (D1), not by a cookie.

Use the Vercel **production domain** (`<project>.vercel.app`, shown under the project's _Domains_), not a per-deployment URL such as `<project>-<hash>-<team>.vercel.app`.

Order: create the Railway service and its domain first (section 2), then the Vercel project (section 3), so each side knows the other's URL; then fill the variables.

### 1. Neon database

For now production **reuses the existing Neon database** that local development uses (human 2026-10-29): Railway gets the same `DATABASE_URL` / `DATABASE_URL_UNPOOLED` values as `backend/.env`. Local development and production therefore share users, sessions and decks; a separate production database (new Neon branch or database, no tables) is a later step.

- **pooled** connection string (host contains `-pooler`) → `DATABASE_URL`
- **direct / unpooled** connection string → `DATABASE_URL_UNPOOLED`

Do not run migrations by hand: the Railway pre-deploy command applies pending migrations in `backend/drizzle/` on every deploy (a no-op when the database is up to date).

### 2. Railway (backend)

1. railway.com → sign in with GitHub → **New Project** → **Empty Project**. Do **not** use _Deploy from GitHub repo_: an unconnected service deploys only when the workflow uploads code.
2. In the project canvas: **Create** (or right click) → **Empty Service**. Open it → **Settings** → rename it, e.g. `backend` (this name is `RAILWAY_SERVICE`).
3. Service **Settings** _(approx.)_:
   - **Source**: nothing connected. **Root Directory**: empty (repo root; npm workspaces need it).
   - **Builder**: Railpack (default). **Build Command**: empty.
   - **Custom Start Command**: `npm run start -w backend`
   - **Pre-deploy Command**: `npm run db:migrate -w backend`
   - **Healthcheck Path**: `/health`
   - **Restart Policy**: _On Failure_, max retries `10`
   - **Watch Paths**: leave empty (no Git source, so they never trigger).
4. Service **Settings → Networking** → **Generate Domain** → note `https://<service>.up.railway.app` with **Target Port** `3000` (must match the `PORT` variable below).
5. Service **Variables** → add (production values, see `.env.example`), after section 3 has given you the Vercel URL:

   | Variable                | Value                                                                                  |
   | ----------------------- | -------------------------------------------------------------------------------------- |
   | `NODE_ENV`              | `production`                                                                           |
   | `DATABASE_URL`          | Neon pooled string (section 1)                                                         |
   | `DATABASE_URL_UNPOOLED` | Neon direct string (section 1)                                                         |
   | `BACKEND_ORIGIN`        | `https://<project>.vercel.app` (the origin the browser sees for `/api`; interim proxy) |
   | `FRONTEND_ORIGIN`       | `https://<project>.vercel.app` (Vercel production URL, no trailing slash)              |
   | `COOKIE_DOMAIN`         | leave empty (set only with the custom domain, section 7)                               |
   | `DISCORD_CLIENT_ID`     | from section 4                                                                         |
   | `DISCORD_CLIENT_SECRET` | from section 4                                                                         |
   | `ADMIN_DISCORD_IDS`     | your Discord user id (comma-separated for several)                                     |

   Also set `PORT` = `3000`, so the process port and the domain's target port (Generate Domain) are guaranteed to match.

6. Project **Settings → Tokens** → create a **project token** for environment `production` → copy it (shown once) → `RAILWAY_TOKEN`.

### 3. Vercel (frontend)

1. vercel.com → sign in with GitHub → **Add New… → Project** → **Import** `project-drasil` (Vercel asks to install its GitHub app for the repo).
2. **Configure Project**: **Root Directory** → **Edit** → `frontend`; **Framework Preset** Vite; build / output / install commands at their defaults; under Root Directory keep **Include files outside the root directory in the Build Step** enabled (`shared/` is imported as `@drasil/shared`).
3. **Environment Variables** (Production): only `VITE_WS_URL` = `wss://<service>.up.railway.app`. Do **not** set `VITE_API_URL` (the workflow builds with it empty, so REST calls go to the same origin's `/api`; a value set here would be ignored by the workflow build anyway). `VITE_*` values are baked into the build, so changing them needs a new workflow run.
4. **Deploy**. This first dashboard deploy may fail or come up without a working API; that is fine, the workflow replaces it. The production domain `https://<project>.vercel.app` is shown on the project page / under _Domains_ (→ Railway `BACKEND_ORIGIN` and `FRONTEND_ORIGIN`). After this, `frontend/vercel.json` (`git.deploymentEnabled: false`) stops every Git-triggered deploy. Optional, for a clean separation: project **Settings → Git → Disconnect**.
5. Project **Settings → General**: copy **Project ID** → `VERCEL_PROJECT_ID`. **Node.js Version**: the newest offered (the build runs on the GitHub runner with Node 26 from `.nvmrc`; the output is static).
6. Org id: team **Settings → General → Team ID** → `VERCEL_ORG_ID` (Hobby / personal account: **Account Settings → General → Vercel ID**) _(approx.)_. Alternative for both ids: run `npx vercel@64.5.0 link` in the repo root and read `.vercel/project.json` (`orgId`, `projectId`; `.vercel/` is gitignored).
7. Token: **Account Settings → Tokens** (vercel.com/account/settings/tokens) → **Create** → scope your team / account, expiration of your choice → `VERCEL_TOKEN`.

### 4. Discord application

discord.com/developers/applications → your app → **OAuth2** → **Redirects** → **Add Redirect** → `https://<project>.vercel.app/api/auth/callback/discord` (the Vercel URL: Discord sends the browser back through the `/api` proxy, so the OAuth state cookies and the session cookie live on the Vercel origin). Must match exactly (scheme, host, path, no trailing slash) and equal `${BACKEND_ORIGIN}/api/auth/callback/discord`. Same client id / secret as local, or a separate production application (cleaner; then use its id / secret in section 2.5).

### 5. GitHub Environment, secrets, variables

1. GitHub → repository → **Settings → Environments → New environment** → name `production` → **Configure environment**.
2. **Deployment branches and tags**: keep **No restriction** (a restriction to protected branches would block tag deploys). **Required reviewers**: leave empty.
3. **Environment secrets → Add environment secret**: `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`, `RAILWAY_TOKEN`.
4. **Environment variables → Add environment variable**: `RAILWAY_SERVICE` = the service name from section 2.2; `BACKEND_URL` = `https://<service>.up.railway.app` (no path, no trailing slash).

### 6. First deploy and verification

1. Actions → **deploy** → **Run workflow** → `main`, `both`.
2. `verify` green, then both deploy jobs. The backend job ends with the health check `→ 200`. Railway → service → **Deployments** → the newest is _Active_; its logs show the migration and `listening on <port>`.
3. `https://<service>.up.railway.app/health` → `{"ok":true}`. Through the proxy: `https://<project>.vercel.app/api/me` → 401 JSON from the backend (not the app's HTML).
4. `https://<project>.vercel.app` loads; a deep link such as `https://<project>.vercel.app/decks` loads on refresh.
5. Log in with Discord → back on `https://<project>.vercel.app/`, logged in. DevTools → Application → Cookies → `https://<project>.vercel.app`: `drasil_session`, `HttpOnly`, `Secure`, `SameSite=Lax`, no `Domain` (host-only). Network: `GET /api/me` (same origin) → 200 with your user.
6. Lobby: presence connects (Network → WS: `wss://<service>.up.railway.app/...`; the matchmaking `POST https://<service>.up.railway.app/matchmake/...` answers with `Access-Control-Allow-Origin: https://<project>.vercel.app`).

**Common failures:** `Missing required environment variable(s)` in Railway logs (a variable from section 2.5 missing); "relation does not exist" (pre-deploy command not set); `Invalid OAuth2 redirect_uri` (section 4 mismatch); CORS errors on `/matchmake` (`FRONTEND_ORIGIN` not exactly the page origin); `/api/...` returns the app's HTML (proxy rewrite missing: check the workflow's "Point the /api proxy" step); login loops back to `/login?error=oauth` (Discord redirect or `BACKEND_ORIGIN` not on the Vercel URL, so the OAuth state cookie is missing); Vercel build "cannot find @drasil/shared" (Root Directory or "include files outside" setting; fallback per C8: Install Command `cd .. && npm ci`, Build Command `npm run build -w frontend`); job fails at "Check configuration" (a secret or variable from section 5 missing).

### 7. Later, at the user-facing release: custom domain, proxy removal (D12 / C9)

The legacy app's domain is taken over then. Frontend at `app.<domain>`, backend at `api.<domain>`: same site, so the session cookie works across the two subdomains (`SameSite=Lax; Secure; Domain=.<domain>`) and the interim `/api` proxy (ADR-055) is removed.

1. Vercel project **Settings → Domains** → add `app.<domain>`; Railway service **Settings → Networking → Custom Domain** → `api.<domain>`. Each shows the DNS record to create.
2. DNS records at the DNS provider:
   - `app` → CNAME → value shown by Vercel
   - `api` → CNAME → value shown by Railway
   - Cloudflare: both **DNS only (grey cloud)**, not proxied (TLS issuance, WebSockets).
3. Wait until both dashboards show the domain verified with a certificate.
4. Code (agent, one change): remove the `/api/:path*` rewrite and its `headers` entry from `frontend/vercel.json` (keep `git` and the SPA rewrite, which can go back to `/(.*)`), remove the "Point the /api proxy" step and the `VITE_API_URL=` prefix from the frontend job of `deploy.yml`, rename / keep `BACKEND_URL` only for the health check; update this document, ADR-055 (superseded) and CLAUDE.md's interim line.
5. Railway variables: `BACKEND_ORIGIN=https://api.<domain>`, `FRONTEND_ORIGIN=https://app.<domain>`, `COOKIE_DOMAIN=.<domain>` (leading dot). Vercel: `VITE_API_URL=https://api.<domain>`, `VITE_WS_URL=wss://api.<domain>`. GitHub variable `BACKEND_URL=https://api.<domain>`.
6. Discord redirect `https://api.<domain>/api/auth/callback/discord` (remove the `vercel.app` one afterwards).
7. Run the workflow with target `both` (Railway variable changes alone redeploy the old build; `VITE_*` changes need a new frontend build).
8. Verify: log in on `https://app.<domain>` → DevTools → Application → Cookies: `drasil_session` with `Domain=.<domain>`, `HttpOnly`, `Secure`, `SameSite=Lax`; `GET https://api.<domain>/api/me` → 200 with your user; lobby presence connects over `wss://api.<domain>`. Existing sessions from the `vercel.app` period do not carry over (new host), users log in once more.
