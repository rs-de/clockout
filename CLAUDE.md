# Claude Code Guide — clockout

## Change Workflow

This project follows the discuss-then-commit loop documented in the `webapp-paradigms` skill's `reference/change-workflow.md` (global, shared across apps — load it if the rule details are unclear, or before changing them). Reasons go into the commit message, lasting decisions into this file. `diary.md` is the closed build history up to November 2026; don't add to it.

Commit messages follow Conventional Commits (see the `conventional-commits` skill) — never add `Co-Authored-By` lines. Prefer `git restore <file>` over the Edit tool when reverting a tracked file to its last committed state.

## Project Commands

```sh
pnpm install        # install dependencies
pnpm dev            # start dev server (port 44200)
pnpm start          # production server
pnpm test           # run all tests (unit + e2e)
pnpm test:unit      # unit tests (Node built-in runner)
pnpm test:e2e       # Playwright e2e suite (tests/e2e.spec.ts)
pnpm typecheck      # tsc --noEmit
pnpm check          # Biome lint + format (auto-fix)
pnpm release:patch  # bump/commit/tag/push -> triggers the deploy pipeline
```

## Ports

Each rushsoft app owns a block of ports so dev servers, tests and agents running in parallel never hit another app's server: clockout uses 44200 (dev), 44201 (e2e), 44202 (Lighthouse server), 44203 (Lighthouse Chrome debugging); shopping-list2 uses 441xx. Tests always start their own server (`reuseExistingServer: false`). When an ad-hoc server is needed, pick a free port outside these blocks and stop only processes you started — never `kill` whatever listens on a port.

## Stack

- Remix 3 (`remix@3.3.0`, pinned exactly) — NOT React, NOT Remix 2 / React Router
- TypeScript 7, Node 26+, pnpm
- Biome — linting and formatting (see `biome.json`)
- No build step — the server uses JIT transpilation via `remix/node-tsx`; browser modules are compiled per request by the asset server

See `.agents/skills/remix/SKILL.md` (from the Remix 3.3 starter) for the mental model. The canonical API docs are the ones installed with the pinned version: search `node_modules/remix/INDEX.md`, then `node_modules/remix/guides/` and `node_modules/remix/src/<subpath>/README.md`. Re-copy the skill from `@remix-run/cli`'s `template/.agents/skills/remix/` when upgrading Remix. Run `npx remix doctor` after structural or configuration changes.

## Layout

- `server.ts` — HTTP server entry point
- `app/routes.ts` — route contract; build every URL with `routes.*.href()` (browser modules may import it)
- `app/router.ts` — middleware wiring (staticFiles, i18n, `render({ assets })`) and controllers
- `app/actions/controller.tsx` — top-level route handlers; `app/actions/doc/` (`/d/:id`), `app/actions/sync/` (`/sync/:id`); `app/actions/manifest.ts` — shared web app manifest
- `app/middleware/i18n.ts` — per-request `lang`/`t` on `context.i18n`
- `app/data/sync-store.server.ts` — file-based store for encrypted sync documents
- `app/ui/` — document shell, App client entry, About page
- `app/utils/` — shared server/browser logic (time math, crypto, i18n, sync engine)
- `app/assets.ts` + `app/assets/` — asset server, browser entry (`entry.ts`), service worker (`sw.ts`), CSS
- Assets: production script/style URLs are content-fingerprinted and `immutable`; the service worker precaches them (`/api/precache`) and serves them cache-first. Reference them only through `assets.ts` (`scriptEntry`, `stylesheetHref`, `getHref`), never as hand-written `/assets/...` paths, and add any new `clientEntry()` module to `precacheAssets`
- `public/` — static files

## Design Decisions

- **Sync conflicts: the last save wins** — edits that couldn't be sent stay in the browser; opening the app doesn't push them, the user's next action does. No merging: not worth the code for an app used by one person per document
