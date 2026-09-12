### ADR-001: Backend runs TypeScript directly with `tsx` in production

- Decision: `backend` has no build step and no `dist/`. `dev` runs `tsx watch src/server.ts`, `start` runs `tsx src/server.ts`; Railway starts the same command.
- Alternatives considered: `tsc` build to `dist/` + `node dist/server.js`; bundling with esbuild/tsup.
- Why: one person operates the project; one fewer pipeline stage, no source/dist drift, stack traces point at the `.ts` files. The startup cost of `tsx` is negligible for a long-running server process.
- Date / status: 2026-09-12, accepted
