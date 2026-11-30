# Changelog

All notable changes to this project are documented here. Format loosely
follows [Keep a Changelog](https://keepachangelog.com/); versioning is
[SemVer](https://semver.org/).

## [1.4.2] - 2026-11-30

### Changed

- The hint to install the app has a close button; it stays away only after
  you close it or tap Install.

## [1.4.1] - 2026-11-29

### Changed

- The coffee button's label always fits on one line.

## [1.4.0] - 2026-11-29

### Added

- "Recommend this app" in the footer sends a link to the app's start page.
  It never shares your own times or the link to them.

### Changed

- The coffee button now uses Wero, via your banking app, instead of
  "Buy me a coffee". The amount is up to you, and it stays voluntary.

### Fixed

- The setup page no longer scrolls sideways on phones.
- The links in the footer are easier to tap.

## [1.3.0] - 2026-11-29

### Added

- If your data is neither saved nor unlocked for 12 months, the encrypted
  copy on the server is deleted. The copy in your browser stays, and your
  next action saves it again.

### Changed

- The server limits how many new documents can be created and how large a
  document can get (about 19 years of working days). Saving an existing
  document is never blocked by the first limit.
- A document is now written to the server completely or not at all, even if
  the server crashes in the middle.

### Fixed

- The examples show the weekday in the language of the page.

## [1.2.2] - 2026-11-27

### Changed

- The version number in the footer now opens this changelog inside the app
  (also offline) instead of on GitHub.

## [1.2.1] - 2026-11-27

### Changed

- The app now opens instantly even with a poor connection: it no longer
  waits for the network to load its own code and styles.

## [1.2.0] - 2026-11-27

### Changed

- No more "New version available" banner: updates are applied quietly the
  next time you come back to the app, never while you're typing.
- Faster first load: the page now loads one stylesheet instead of six.
- Upgraded to Remix 3.3 and Node 26; the production image is smaller and
  no longer ships build tools or package managers.

### Fixed

- App updates now reliably replace the previous version's offline cache.
  Every release used the same cache name before, so old pages and files
  could linger after an update.

### Security

- Pages are served with a Content-Security-Policy and the usual security
  headers (no framing, no MIME sniffing, a strict referrer policy).

## [1.1.0] - 2026-08-11

### Added

- The Feierabend ("done for today") landing screen shows a summary of the
  day it just booked — worked, booked, and the resulting depot balance.
- Its Back button now undoes that booking — restoring the exact blocks
  that were folded into it — instead of only dismissing the screen. Undo
  stays available until the next day's tracking actually starts; after
  that, Back goes back to a plain dismiss.
- The landing screen's icon now varies by month: tulips in spring, ice
  cream in summer, a falling leaf in autumn, a fireplace scene in winter,
  and a Christmas tree in December.

### Fixed

- The landing screen no longer stops appearing for the rest of a session
  after its very first dismissal — every new booking gets its own fresh
  Feierabend screen (and undo opportunity), not just the first one that
  session.

## [1.0.0] - 2026-08-10

### Added

- Block-edit time inputs autosave once a row is finished (on blur) —
  editing a block's start/end no longer requires a manual Save click for
  every change; the always-visible Save button still works the same for
  anyone without JS.
- A per-block Clear (×) button removes a completed entry outright, or
  resets it in place if it's the trailing one.

### Changed

- The block-form's Save button reflects live sync status instead of a
  static label: it reads "Synced" (with a checkmark) once autosave is
  active, and shows a spinner while a save is actually in flight — Start/
  Stop and Book keep their own, separate status treatment.

### Fixed

- Pressing Enter in a block's time input no longer clears an unrelated,
  earlier block instead of saving the edit — the per-row Clear button no
  longer competes with Save for the browser's implicit Enter-submission.
- Pressing Enter to finish a block edit no longer silently discards it —
  a race between autosave's own display resync and the still-focused
  field (Enter, unlike Tab or clicking away, doesn't blur the field
  first) could overwrite the just-saved value with nothing.

## [0.4.0] - 2026-07-30

### Added

- Greeting landing screen shown instead of the tracking view whenever
  there's nothing to actually show yet: "Good morning" / "Welcome back"
  with a "Start work" button before anything's tracked, or the existing
  "Done for today" headline with a "Back" button once the day is booked
  out.
- A "booked out for the day" example scenario, alongside a
  `next-morning` example demonstrating the new greeting screen.

### Fixed

- Booking late at night no longer projects a bogus middle-of-the-night
  quitting time; a "Done for today — see you tomorrow!" headline shows
  instead.
- "Start work" on the greeting landing now actually starts the block,
  instead of only dismissing the landing screen.

## [0.3.0] - 2026-07-29

### Changed

- Replaced the weekly-target + event-log tracking model with a daily
  model: work is tracked in blocks (start/stop), overtime banks to a
  depot, and each day closes with an explicit booking against a daily
  minimum/max (see `requirements.md`).

### Added

- Live depot-after-booking preview in the booking form.
- Booking tops up a short day from the depot, capped at the daily max.
- Past-tense wording and a warning color once quitting time has passed.
- Block edits commit via an explicit Save button, not on every keystroke.

### Fixed

- Booking now banks only the overflow above the daily max, not all
  overtime above the minimum.
- The quitting-time estimate freezes once the minimum is covered and
  tracking stops, instead of continuing to drift with the clock.
- A document from before this rewrite (the v0.2.5 weekly-target/event-log
  model) no longer crashes the app on load — it starts fresh under the
  same id/password, with a one-time notice explaining the reset.

[1.0.0]: https://github.com/rs-de/clockout/compare/v0.4.0...v1.0.0
[0.4.0]: https://github.com/rs-de/clockout/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/rs-de/clockout/compare/v0.2.5...v0.3.0
