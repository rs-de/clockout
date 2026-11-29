# Engineering Paradigms Realized in clockout

Key properties of a well-built web application that this project embodies.

---

## 1. Validate on submit, not before — and stay stateless

A form shows no validation feedback at all until the user actually
attempts to submit, mirroring how a plain HTML form behaves with no
JavaScript: native constraint validation only fires at submission time,
not while typing. Constraints natively expressible in HTML (`required`,
`min`/`max`) are left entirely to the browser. For the one thing HTML
can't express — cross-field checks like a password-confirmation match —
the Constraint Validation API (`input.setCustomValidity(...)`) is used
instead of app state: the browser itself decides *when* to surface the
message (on submit attempt, exactly like `required`) and keeps it live as
the user fixes the field. No "has the user submitted yet" flag, no
manually rendered error paragraph — the validity lives entirely in the
DOM, not in the component.

## 2. Reserve one fixed slot below each field for hint/error text

Every form field's description text renders in the same place: directly
below its input (or input row) — never above it, never beside the label.
That slot is the one place feedback about the field ever appears, so if
a validation or sync error for that field is added later, it lands in a
slot the layout already reserves. Nothing above it shifts. A field
starts with the hint occupying that space, so the layout is never
"tighter" before an error appears than after.

Confirmed 2026-07-20: the setup form's per-field hints (`app/ui/app.tsx`,
`.field-hint` in `app/assets/app.css`) originally sat between the
`<legend>`/label and the input — the user asked for them to always sit
under the input instead, specifically so error feedback has a stable
home without the layout jumping when it appears.

The gap size itself must match everywhere too, not just the position.
`.field-hint`'s own top margin gave the right gap inside a `<fieldset>`
(no flex layout there), but the same margin *added to* the `.form-field`
wrapper's flex `gap` for the date-format field, making that one field's
hint sit visibly farther from its input than the rest. Fixed by zeroing
the margin specifically where the parent already supplies the gap
(`.form-field > .field-hint { margin-top: 0; }`) — one spacing mechanism
wins per context, they don't both apply to the same element.

## 3. Corrections are new events, not rewrites of history

> The code described here is gone: the rewrite of 2026-07-28 (diary entry 54)
> replaced the event log with day blocks and a booking ledger, and nothing
> edits past days any more. The lesson still holds, and the ledger keeps it:
> closing a day appends a booking (`bookDay`), and the depot is always read
> from the latest one. The one exception is undoing the latest booking
> (`unbookDay`), possible only until the next day's tracking starts.

`TrackingData.events` (`app/utils/time-tracking.ts`) has been append-only
from the start — `toggleTracking`/`resolveCatchup` only ever push new
`start`/`stop`/`skipDay` events, never mutate or delete one. When the
weekly-breakdown edit feature (2026-07-25) needed to let a user correct an
*already-recorded* day's total, the first draft broke that rule: it deleted
every event on that calendar day and rewrote a fresh pair. That's exactly
the kind of change event-sourcing is meant to rule out on sight — it looked
locally reasonable but was quietly unsafe the moment a day's events weren't
self-contained (a session chained past midnight from `resolveCatchup` has
its stop on the *next* calendar day; deleting "this day's events" would
have orphaned that stop, corrupting the neighboring day). It also meant
inventing a whole `isEditableDay` guard just to detect and forbid the
unsafe cases.

The fix was to stop rewriting anything. `editDay` appends a single signed
`"adjust"` event — the delta between the entered total and the day's
current total — anchored at that day's local midnight, and
`workedSecondsInRange` sums any `"adjust"` events whose own timestamp falls
in the queried range right alongside real start/stop overlap. Every
consumer (`weeklyBreakdown`, `summarize`'s daily/weekly totals) picks the
correction up automatically, with zero special-casing at any call site,
because they all already go through the one shared range-summing function.
This also deleted `isEditableDay` entirely: since nothing is rewritten,
there's no unsafe case left to detect — any day, no matter how its
existing events are shaped, can be corrected safely.

**The general shape**: modeling history as an ordered log of facts that
are only ever appended, never mutated or deleted, and letting every
derived value (a total, a "current state") be *computed* from that log
rather than stored and patched — the same principle applies whether the
facts are literal domain events (as here) or a signed delta record like
this one. A rewrite-in-place approach might look correct for the common
case and only reveal its unsafe edges under a rarer combination the author
didn't enumerate; the append-only version doesn't have those edges to find,
because it never needs to reconstruct what to delete.

## 4. Every mutating action is a submit button; its own status lives inside it

Every form that mutates data (setup, unlock, settings, block edits,
booking, the Start/Stop toggle) has exactly one always-visible
`<button type="submit" name="_action" value="...">` — never a plain
`type="button"` with an onClick handler standing in for a real submit.
JavaScript then layers status *onto* that same button instead of adding a
separate status line elsewhere on the page: a small icon (spinner while
saving/syncing, a checkmark that fades after ~1.8s once synced, a warning
that persists on failure) prepends the label, and a visually-hidden span
appends the same status in words so a screen reader hears e.g.
"Save — Synced" (`ActionButtonBody` in `app.tsx`). The label itself never
changes — only the icon and the hidden suffix do — so the button's hit
target and meaning stay stable. This replaced a standalone `.sync-status`
paragraph that used to sit below the toggle button (confirmed 2026-08-09):
consolidating status into the button that caused it saves the screen space
a separate status line cost, and it scales to any number of independent
actions (toggle, block-save, booking) each carrying its own status without
needing a single shared status slot to arbitrate between them.

A block edit's start/end time fields also get a debounced autosave: typing
resets a ~1.2s timer, and once it fires, the same commit path the manual
Save button uses runs automatically. The manual button stays live the
whole time — autosave is a JS enhancement layered on top of the working
submit, never a replacement for it (progressive-enhancement paradigm). A
small dot renders in the Save button while the timer is armed but hasn't
fired yet, so "there are unsaved edits, but nothing's happened yet" is
visible without a separate line either.

**The bug this surfaced**: the first version called `handle.update()`
*before* `await saveTrackingData(data)` in each handler, specifically so
the button's busy icon would appear the instant a click happened, without
waiting on the IndexedDB write. That broke an invariant the app already
depended on elsewhere (tests, and a real reload immediately after an
action): the UI must never show a new state before it's durably persisted.
With the update moved early, a `page.reload()` right after clicking Start
could race the write and land back on the "nothing worked yet" screen —
three e2e tests failed exactly this way. The fix was to put `handle.update()`
back *after* the awaited save, same as before, and accept that the local
write (single-digit milliseconds) simply doesn't get its own visible busy
frame — the meaningful, visible busy state is the network sync phase,
which already gets one for free the moment `syncEngine.sync()` flips its
own status and calls back into `handle.update()`. **The general shape**:
a UI update that depends on a mutation must never be scheduled ahead of
that mutation's own durable completion, even for the sole purpose of
showing a loading indicator sooner — if the indicator needs to appear
before the write settles, it has to be a state independent of the
mutated data itself, not a side effect of rendering the (not-yet-saved)
new data early.
