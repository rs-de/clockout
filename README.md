# ClockOut

A lean, private time tracker: clock in, clock out, and see at a glance when
you're done for the day — plus a depot that banks worked time you don't book.

- **No account.** A document is identified by a random id in the URL —
  bookmark it to come back. The app works on a copy in the browser
  (IndexedDB).
- **Encrypted sync.** Every change is also sent to the server, encrypted in
  the browser first: a password derives the sync key (PBKDF2 → AES-GCM, Web
  Crypto). The server stores the ciphertext plus the id, salt and IV, never
  the password or key. If local storage is cleared, the link and the password
  bring back the last synced state.
- **Last save wins.** A failed send is retried while the app stays open;
  after a reload it goes out with the next action. The client's state
  replaces the server's.
- **Booking ledger.** Closing a day appends a booking that records the new
  depot; the current depot is always the one in the latest booking.
- **Installable PWA.** Works offline once opened, via a service worker,
  prompts to save the password, and offers itself for the home screen.
- **English and German**, resolved from the browser's `Accept-Language`.

See [`requirements.md`](requirements.md) for the full behavior spec and
[`paradigms.md`](paradigms.md) for patterns worth reusing elsewhere.

Built with [Remix 3](https://remix.run) (`3.3.0`) on Node 26+.

## Commands

```sh
pnpm install        # install dependencies
pnpm dev            # start dev server
pnpm start          # production server
pnpm test           # run all tests (unit + e2e + quality)
pnpm test:unit      # unit tests (Node built-in runner)
pnpm test:e2e       # Playwright e2e suite (tests/e2e.spec.ts)
pnpm typecheck      # tsc --noEmit
pnpm check          # Biome lint + format + i18n check (auto-fix)
```

## Layout

- `app/actions/controller.tsx` — top-level route actions (pages, manifest,
  service worker, version endpoint).
- `app/actions/sync/controller.tsx` — the encrypted-document sync endpoint
  (`GET`/`PUT /sync/:id`).
- `app/data/sync-store.server.ts` — file-based storage for synced
  ciphertext, one JSON file per document.
- `app/actions/doc/controller.tsx` — the per-document page and manifest
  (`/d/:id`); `app/actions/manifest.ts` — the shared web app manifest.
- `app/middleware/i18n.ts` — resolves the request language once, as
  `context.i18n`; rendering uses Remix's own `render({ assets })`.
- `app/ui/` — document shell, tracking/setup/unlock screens, About page.
- `app/utils/` — pure logic: blocks, bookings + time math, crypto, i18n, sync
  engine, examples.
- `app/i18n/` — generated German dictionary (`pnpm i18n:sync`/`i18n:check`
  keep it honest against `t()` call sites).
- `app/assets.ts` / `app/assets/` — asset pipeline, client entry (SW
  registration, silent update on return, install banner), service worker.

## Deploy

Single Fly.io host with a persistent volume for the sync store (no managed
database — the store is schemaless files). The Docker image is two-stage on
an exactly pinned `node:26.x-alpine` base: pnpm only exists in the deps
stage, the runtime has production dependencies only and no package managers. `.github/workflows/deploy.yml`
gates a deploy on typecheck/lint/i18n-check/unit tests, then runs on every
`v*` tag. Cut a release with:

```sh
pnpm release:patch   # or release:minor / release:major
```

Bumps `package.json`'s version, commits, tags, and pushes both — the tag
is what triggers the pipeline above.
