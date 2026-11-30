# Build Diary — clockout

Pre-diary: `npx remix@next new clockout`, pnpm, pnpm install (baseline)
Pre-diary (retroactive): register scaffolded Remix skill for Claude Code
   `ln -s ../../.agents/skills/remix .claude/skills/remix`

---

1. Initialize git repository and record build diary
   `git init && git add -A && git commit -m "chore: initial remix3-beta install"`

2. Strip scaffold demo, reduce to hello world page
   `(delete scaffold-home-page.tsx, prompt-button.tsx; simplify controller.tsx)`

3. Add Biome as linter/formatter with VSCode integration
   `(add @biomejs/biome, biome.json, .vscode/settings.json, lint/format/check scripts)`

4. Add CLAUDE.md with diary workflow, fix AGENTS.md commands
   `(create CLAUDE.md, update AGENTS.md npm -> pnpm)`

5. Event-log types + pure Tages-/Wochen-Restzeit calculation utilities
   `(add app/utils/time-tracking.ts + test/time-tracking.test.ts)`

6. Add nanoid document id to TrackingData (whole history resource, not per-event)
   `(pnpm add nanoid; add id + createTrackingData(); dailyMaxMin -> dailyMax)`

7. Password-derived encryption (PBKDF2 -> AES-GCM) via Web Crypto
   `(add app/utils/crypto.ts + test/crypto.test.ts)`

8. Wire encryption to TrackingData: encrypt/decrypt whole document
   `(add app/utils/tracking-document.ts + test/tracking-document.test.ts)`

9. Local IndexedDB persistence for TrackingData (decrypted, durable write-buffer)
   `(pnpm add -D fake-indexeddb; add app/utils/local-store.ts + tests)`

10. Setup + tracking screens; plain CSS (no CSS-in-JS); widen asset allowlist
    `(add app/ui/app.tsx, app/assets/app.css; fix SSR-crashing setInterval)`

11. Persist browser-verification recipe learned while checking step 10
    `(add .claude/skills/verify/SKILL.md: launch/drive steps, gotchas)`

12. Server-side sync storage for encrypted documents (no crypto server-side)
    `(add app/data/sync-store.server.ts, /sync/:id GET+PUT route+controller)`

13. Wire client to push encrypted syncs after setup/toggle; show sync status
    `(edit app/ui/app.tsx: session-scoped password, fetch PUT /sync/:id)`

14. Recovery flow: bookmarkable /d/:id, unlock screen after storage cleared
    `(add doc route+action, unlock view, history.replaceState on setup)`

15. Fly.io deploy config (single host, volume-backed sync store)
    `(add Dockerfile, .dockerignore, fly.toml; pin packageManager)`

16. Catch-up flow: backfill forgotten stop with per-day hours (req #9)
    `(add catchupDays/resolveCatchup; add catchup form to app.tsx + tests)`

17. Extend catch-up to also cover multi-day gaps after a clean stop (req #9)
    `(edit requirements.md #9; generalize catchupDays/resolveCatchup + tests)`

18. Never disable submit for live validation; validate on submit instead
    `(edit app.tsx setup form; add paradigms.md with this pattern)`

19. Always show the most recent session's start time (req #7)
    `(add startedAt to TrackingSummary/summarize; render in app.tsx)`

20. Discard start/stop pairs under 1 minute as accidental taps (req #10)
    `(add toggleTracking/MIN_SESSION_SEC; wire into handleToggle + tests)`

21. Offset-based event resolver, foundation for demo examples + QA fixtures
    `(add resolveRelativeEvents/RelativeEvent to time-tracking.ts + tests)`

22. "About" page + in-memory example demos, seeded via /example/:id (req #11)
    `(add examples.ts, about.tsx, /example+/about routes; wire app.tsx + tests)`

23. Fix: chain catch-up sessions sequentially (fixes wrong weekly total)
    `(edit resolveCatchup: chain days instead of midnight-anchoring; tests)`

24. Day-remaining floors at 0 once the week's target is already met (req #12)
    `(edit summarize: floor dailyRemainingSec unless today itself overruns)`

25. Always show a per-day weekly breakdown; add "did not work" checkbox
    `(add weeklyBreakdown + skipDay event type; wire checkbox in app.tsx)`

26. Merge catch-up form into the breakdown: any blank day gets inline fields
    `(add weeklyEntryDays; resolveCatchup matches day0 by date; app.tsx)`

27. Exclude a stale (pre-today) open session's bleed from today too
    `(edit time-tracking.ts: staleOpenSessionOverlap; examples.ts; tests)`

28. Add configurable dateFormat (de/iso/auto) to setup form, default "de"
    `(add date-format.ts; dateFormat in TrackingSettings; setup <select>)`

29. Add i18n: hash-keyed t(), dev-time sync script, Accept-Language detect
    `(add i18n.ts/de.ts/i18n-sync.ts; t() in app.tsx/document.tsx/about.tsx)`

30. Add pnpm check gate: fail if any t() string isn't synced/translated
    `(add --check to i18n-sync.ts; wire into package.json's check script)`

31. Fix catch-up days reappearing/auto-resolving; only answered days save
    `(edit time-tracking.ts: weeklyEntryDays event check; skip flags; app.tsx)`

32. Add a permanent Playwright e2e suite (adopts the new global standard)
    `(pnpm add -D playwright @playwright/test; config + tests/e2e.spec.ts)`

33. Weekends are exempt from mandatory catch-up & default weekly display
    `(edit time-tracking.ts: weekend-aware catchupDays/entryDays/breakdown; tests)`

34. i18n: key translations by source text directly, drop the FNV-1a hash
    `(edit i18n.ts/i18n-sync.ts/de.ts; update global webapp-paradigms i18n.md)`

35. Site shell: corporate-default header/footer (own brand, github differs)
    `(add navbar.tsx/footer.tsx; edit document.tsx/app.css; i18n:sync)`

36. PWA setup: manifest, service worker, apple touch/splash icons wired in
    `(add sw.ts; edit assets.ts/routes.ts/controller.tsx/document.tsx/entry.ts)`

37. Harvest "hint/error slot below input" pattern into paradigms + skill
    `(add paradigms.md #2; edit global webapp-paradigms forms.md/SKILL.md)`

38. Persist derived sync key so reopening the app never re-asks for password
    `(split key-derivation from encrypt/decrypt; add sync-key IDB store)`

39. Coalescing sync engine: abort-superseded + gen-counter + backoff retry
    `(add app/utils/sync-engine.ts, adapted from shopping-list2's pattern)`

40. Adopt Open Props tokens for border-size/spacing/duration (drop 2 dead vars)
    `(pnpm add open-props; @import in app.css; also dropped dead --color-border)`

41. Add Lighthouse quality gate (perf>=80, a11y/bp/seo>=90) across pages
    `(pnpm add -D lighthouse; add scripts/lighthouse.ts; wire test:quality)`

42. Console-guard fixture: any warning/error/pageerror fails the e2e test
    `(edit e2e.spec.ts: base.extend page override; update verify skill)`

43. Inline edit for an already-recorded day: pencil icon -> h/m fields -> save
    `(add editDay "adjust" event to time-tracking.ts; wire into app.tsx/css)`

44. Input validation audit: password strength, sync payload/body size caps
    `(edit app.tsx: minLength=8 on setup password; sync/controller.tsx: caps)`

45. Source maps: tried dropping entirely, reverted (broke @remix-run/ui maps)
    `(assets.ts: keep sourceMaps on, keep the fixed fetchAsset wrapper)`

46. SW: never intercept .map requests — real root cause of lingering errors
    `(edit sw.ts: return early on url.pathname.endsWith(".map"))`

47. Reword full history to Conventional Commits; add a skill to keep it so
    `(filter-branch --msg-filter reword.sh -- main; add conventional-commits skill)`

48. Real navigation on setup/unlock + Credential Management API for save-password
    `(edit app.tsx/sync-engine.ts: navigate post-sync; add password-credential.d.ts)`

49. Add version-update banner + Add-to-Home-Screen hint (site default pattern)
    `(add /api/version, SW_UPDATED/CO_FORCE_FRESH; edit entry.ts/sw.ts/app.css/de.ts)`

50. Add tag-triggered deploy pipeline (site default recipe, no DB/Prisma step)
    `(add .github/workflows/deploy.yml; edit .dockerignore)`

51. Add release:patch/minor/major scripts to trigger the deploy tag
    `(edit package.json/README.md/CLAUDE.md: pnpm version + push + tags)`

52. Backfill is fully data-driven; hide Start/Stop until week is answered
    `(edit time-tracking.ts/app.tsx/*.test.ts/e2e.spec.ts: guard + toggle gate)`

53. Settings screen from home; fix PWA 100vh layout bug; numeric keypad
    `(edit app.tsx/app.css/de.ts/e2e.spec.ts: settings view, dvh, inputmode)`

54. Redesign spec: drop weekly model for day/block/depot + Feierabend time
    `(edit requirements.md: replace weekly target/breakdown with new model)`

55. Rewrite core data model: day blocks + depot + Buchung/Feierabend calc
    `(rewrite time-tracking.ts + time-tracking.test.ts for the new model)`

56. Migrate tracking-document.ts payload to blocks/bookings; keep English idents
    `(edit tracking-document.ts + 2 test fixtures; rename Buchung/feierabendSec)`

57. Rewrite app.tsx for the new model: setup/settings + block/booking UI
    `(edit app.tsx/app.css/de.ts: daily-minimum config, blocks, Buchen form)`

58. Validate booking time <= daily max; native tooltip error (req #11)
    `(edit app.tsx: syncBookingTimeValidity on h/m inputs; e2e.spec.ts; de.ts)`

59. Booking tops up short days from depot; drawdown decreases it (req11)
    `(edit time-tracking.ts: defaultBookingSec/bookDay; app.tsx; tests)`

60. Block edits commit via form submit, not per-keystroke change
    `(add applyBlockEdits; app.tsx: block-form + Save button; tests)`

61. Live-preview the depot balance a booking would produce
    `(edit time-tracking.ts: previewDepotAfterBooking; app.tsx/de.ts/tests)`

62. Correct req #11: only the daily-max overflow banks, not all overtime
    `(edit time-tracking.ts: bookingDelta; requirements.md; tests)`

63. Freeze Feierabend once the minimum's covered and tracking stops
    `(edit time-tracking.ts: quittingTimeSec anchor; requirements.md; tests)`

64. Detect pre-rewrite (events-shaped) local/synced docs; start fresh
    `(add isCurrentTrackingData; wire app.tsx load + unlock to fresh-start)`

65. Add CHANGELOG.md, preparing an Unreleased section for the next minor
    `(add CHANGELOG.md: Keep a Changelog format, v0.2.5...HEAD summary)`

66. Show a "done for today" headline instead of a bogus late-night quitting time after Book
    `(edit time-tracking.ts/app.tsx/examples.ts: add isDoneForToday; tests)`

67. Move sync status into each submit button; add debounced block-edit autosave
    `(edit app.tsx/app.css/de.ts: ActionButtonBody, name=_action, autosave)`

68. Add a per-block clear (×) button, reusing applyBlockEdits' existing collapse
    `(edit app.tsx/app.css/de.ts: block-row__clear button; e2e tests)`

69. Switch block-edit autosave to row-blur; Save button shows live sync status
    `(edit app.tsx/app.css: autosaveOnFocusOut; ActionButtonBody status)`

70. Fix Enter on block inputs: wrong-button submit, then a commit/remount race
    `(edit app.tsx: clear-form + form=; blur-before-commit guard; e2e tests)`

71. Feierabend screen shows day summary; Back undoes the booking until next day starts
    `(edit time-tracking.ts: Booking.blocks snapshot, unbookDay; app.tsx/de.ts; e2e tests)`

72. Feierabend icon varies by season/month (tulips/ice cream/leaf/fireplace/tree)
    `(add getSeason to date-format.ts, incl. a December-only "christmas"; FeierabendIcon in app.tsx; app.css)`

73. Upgrade remix beta.5 → 3.3.0: remix/component, render({ assets }), ImportMap
    `(edit imports+assets.ts+entry.ts+document.tsx+router.ts; rm render.tsx)`

74. CSP via csp() (nonce on import maps) + X-Frame-Options/nosniff/Referrer-Policy
    `(edit router.ts+server.ts; e2e: nonce, soft-nav under CSP, static headers)`

75. Drop nanoid + open-props: crypto generateId(), 12 Open Props tokens inlined in app.css
    `(add utils/id.ts+test; edit app.tsx+time-tracking.ts+app.css+document.tsx; rm .vscode tsdk.path)`

76. Silent updates: drop the update banner + version polling; reload on return, not while editing
    `(edit entry.ts; add utils/document-reload.ts — Remix intercepted location.reload(); unlock uses it too)`

77. Fingerprinted assets, precached and cache-first in the SW; e2e runs production
    `(edit assets.ts+document.tsx+sw.ts+controller.tsx; add /api/precache; e2e Lie-Fi + fingerprint tests)`

78. In-app /changelog (marked, precached) instead of linking to GitHub — same as shopping-list2
    `(pnpm add marked; edit routes.ts+controller.tsx+footer.tsx+sw.ts+app.css; e2e footer → changelog)`

79. Delete server copies neither saved nor unlocked for 12 months; say so in About
    `(edit sync-store.server.ts+server.ts+about.tsx+de.ts; requirements #13; tests)`

80. Limit new documents (10/min, 1,000 in total) and document size (500 kB)
    `(add utils/rate-limit.ts; edit sync controller+store; requirements #14; tests)`

81. Replace Buy Me a Coffee with a Wero popover (QR code on desktops), own cup icon
    `(add ui/coffee.tsx + icons/wero-qr.svg; edit navbar/document/css/de.ts; e2e)`

82. Recommend the app from the footer: share sheet or copy, always the start page
    `(add ui/share-app.tsx + assets/share-app.ts + icons/app-qr.svg; shared .app-popover; e2e)`

---

Closed on 2026-12-01: most entries repeated the Git history. Reasons now go into
the commit messages (`git log`), lasting decisions into `CLAUDE.md`.
