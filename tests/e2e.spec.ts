import { test as base, expect, type Page } from "@playwright/test"

// Every test gets a console guard for free via this `page` override — a
// warning or error (source-map issues, unhandled rejections, etc.) fails
// the test instead of silently passing, so browser-console cleanliness is a
// regression check, not something re-verified by hand on every change.
const test = base.extend({
	page: async ({ page }, use) => {
		const issues: string[] = []
		page.on("console", (msg) => {
			if (msg.type() === "warning" || msg.type() === "error") {
				issues.push(`${msg.type()}: ${msg.text()}`)
			}
		})
		page.on("pageerror", (err) => issues.push(`pageerror: ${err.message}`))

		await use(page)

		expect(issues, issues.join("\n")).toEqual([])
	},
})

async function setUpTracking(page: Page, password = "correct horse battery") {
	await page.goto("/")
	await page.getByLabel("Password", { exact: true }).fill(password)
	await page.getByLabel("Repeat password").fill(password)
	await page.getByRole("button", { name: "Save and start tracking" }).click()
	await expect(page).toHaveURL(/\/d\//)
	// A fresh day lands on the greeting landing screen first. "Start work"
	// both dismisses it and stamps the first block's start — immediately
	// stop again so this helper lands on the same "nothing started yet"
	// tracking view every other test expects (the sub-minute block gets
	// discarded, requirement #10 — same mechanics as the discard test below).
	await page.getByRole("button", { name: "Start work" }).click()
	await page.getByRole("button", { name: "Stop" }).click()
	await expect(page.getByRole("button", { name: "Start" })).toBeVisible()
}

/** Fills a block's start/end via its time inputs (not the Start/Stop
 * buttons) — the buttons stamp the real current time, so completing a
 * multi-hour session through them would mean actually waiting hours. The
 * block-editing form has its own always-visible "Save" submit button,
 * standard HTML form structure — no focus-tracking or dynamic swapping. */
async function fillBlock(
	page: Page,
	index: number,
	start: string,
	end: string,
) {
	const rows = page.locator(".block-list li")
	const rowsBefore = await rows.count()
	const startInput = page.locator('input[aria-label="Start"]').nth(index)
	await startInput.fill(start)
	const endInput = page.locator('input[aria-label="End"]').nth(index)
	await endInput.fill(end)
	await page.getByRole("button", { name: "Save" }).click()
	// handleBlockFormSubmit's save is fire-and-forget (app.tsx) — wait for
	// the completed block's trailing empty row to actually appear (proof
	// data.blocks re-rendered from the saved state, which only happens
	// after saveTrackingData() resolves) before returning, so a caller
	// relying on the committed data (worked time, depot, a reload) can't
	// race ahead of the write reaching IndexedDB.
	await expect(rows).toHaveCount(rowsBefore + 1)
}

test("home page loads the setup form", async ({ page }) => {
	await page.goto("/")
	await expect(page.locator("h1")).toHaveText("ClockOut")
	await expect(page.getByText("Daily minimum")).toBeVisible()
	await expect(page.getByText("Daily max")).toBeVisible()
	await expect(
		page.getByRole("button", { name: "Save and start tracking" }),
	).toBeVisible()
})

test("no page scrolls sideways on a small phone", async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 640 })
	const paths = ["/", "/about", "/changelog", "/example/lunch-break"]
	for (const path of paths) {
		await page.goto(path, { waitUntil: "networkidle" })
		const width = await page.evaluate(
			() => document.documentElement.scrollWidth,
		)
		expect(width, path).toBeLessThanOrEqual(320)
	}
})

test("a fresh day shows a greeting landing screen instead of jumping straight to tracking", async ({
	page,
}) => {
	await page.goto("/")
	await page
		.getByLabel("Password", { exact: true })
		.fill("correct horse battery")
	await page.getByLabel("Repeat password").fill("correct horse battery")
	await page.getByRole("button", { name: "Save and start tracking" }).click()
	await expect(page).toHaveURL(/\/d\//)

	await expect(page.getByText(/^(Good morning|Welcome back)$/)).toBeVisible()
	await expect(page.getByRole("button", { name: "Start work" })).toBeVisible()
	await expect(
		page.getByRole("button", { name: "Start", exact: true }),
	).toHaveCount(0)

	// "Start work" both dismisses the landing and stamps the first block's
	// start — one click straight into a running day, not an extra step.
	await page.getByRole("button", { name: "Start work" }).click()
	await expect(page.getByRole("button", { name: "Stop" })).toBeVisible()
	await expect(
		page.locator('input[aria-label="Start"]').first(),
	).not.toHaveValue("")
})

test("setup creates tracking data; Start persists a block across reload", async ({
	page,
}) => {
	await setUpTracking(page)

	await page.getByRole("button", { name: "Start" }).click()
	await expect(page.getByRole("button", { name: "Stop" })).toBeVisible()
	await expect(
		page.locator('input[aria-label="Start"]').first(),
	).not.toHaveValue("")

	await page.reload()
	await expect(page.getByRole("button", { name: "Stop" })).toBeVisible()

	// The reload must have rehydrated the sync key from IndexedDB, not just
	// the plaintext tracking data — otherwise this edit would silently stop
	// pushing to the server until the password is re-entered.
	await page.getByRole("button", { name: "Stop" }).click()
	// Sync status renders inside the toggle button itself (an aria-live
	// visually-hidden suffix on its accessible name), not a separate status
	// line — locate it by its stable class since the button's own label
	// flips ("Stop" -> "Start") the instant the toggle fires.
	await expect(page.locator(".toggle-button")).toHaveAccessibleName(/Synced/)
})

test("a session shorter than a minute is discarded instead of closing the block", async ({
	page,
}) => {
	await setUpTracking(page)

	await page.getByRole("button", { name: "Start" }).click()
	await page.getByRole("button", { name: "Stop" }).click()

	// Back to Start, and the block is empty again — as if it never happened.
	await expect(page.getByRole("button", { name: "Start" })).toBeVisible()
	await expect(page.locator('input[aria-label="Start"]').first()).toHaveValue(
		"",
	)
})

test("the clear button resets a running block back to empty in place, since it's also the last one", async ({
	page,
}) => {
	await setUpTracking(page)

	await page.getByRole("button", { name: "Start" }).click()
	await expect(page.getByRole("button", { name: "Stop" })).toBeVisible()
	await expect(
		page.locator('input[aria-label="Start"]').first(),
	).not.toHaveValue("")
	await expect(page.locator(".block-list li")).toHaveCount(1)

	await page.getByRole("button", { name: "Clear this entry" }).click()

	// Still exactly one (now empty) block — nothing to collapse away, since
	// the block being cleared was already the sole/trailing one.
	await expect(page.locator(".block-list li")).toHaveCount(1)
	await expect(page.locator('input[aria-label="Start"]').first()).toHaveValue(
		"",
	)
	await expect(page.getByRole("button", { name: "Start" })).toBeVisible()
})

test("the clear button removes a completed, non-trailing block entirely", async ({
	page,
}) => {
	await setUpTracking(page)

	await fillBlock(page, 0, "07:00", "18:00")
	// The completed block plus the auto-appended trailing empty one.
	await expect(page.locator(".block-list li")).toHaveCount(2)

	await page.getByRole("button", { name: "Clear this entry" }).click()

	// Collapses back to just the one (already-trailing) empty block, not
	// left behind as a second, meaningless empty row.
	await expect(page.locator(".block-list li")).toHaveCount(1)
	await expect(page.locator('input[aria-label="Start"]').first()).toHaveValue(
		"",
	)
	await expect(page.getByText("Depot: 0h 00m")).toBeVisible()
})

test("pressing Enter while editing a block commits the edit, even when an earlier row's Clear button exists", async ({
	page,
}) => {
	await setUpTracking(page)

	// A completed row 0 (so its Clear button renders) sitting ahead of row 1
	// in the DOM — implicit Enter-submission used to pick the first
	// type="submit" button in tree order, which was row 0's Clear button,
	// not the Save button, silently wiping row 0 instead of saving row 1.
	await fillBlock(page, 0, "07:00", "18:00")
	await expect(
		page.getByRole("button", { name: "Clear this entry" }),
	).toHaveCount(1)

	const rows = page.locator(".block-list li")
	const startInput1 = page.locator('input[aria-label="Start"]').nth(1)
	const endInput1 = page.locator('input[aria-label="End"]').nth(1)
	await startInput1.fill("09:00")
	await endInput1.click()
	await page.keyboard.type("1700")
	await page.keyboard.press("Enter")

	// Row 0 must survive untouched, and row 1's edit must actually commit —
	// same proof-of-persistence signal as fillBlock: a new trailing row only
	// appears once the now-completed row 1's write has actually landed.
	await expect(rows).toHaveCount(3)
	await expect(page.locator('input[aria-label="Start"]').first()).toHaveValue(
		"07:00",
	)
	await expect(page.locator('input[aria-label="End"]').first()).toHaveValue(
		"18:00",
	)
	await expect(startInput1).toHaveValue("09:00")
	await expect(endInput1).toHaveValue("17:00")
})

test("the Save button reads Synced by default, since edits autosave — Save is only its accessible-name fallback", async ({
	page,
}) => {
	await setUpTracking(page)

	const saveButton = page.getByRole("button", { name: "Save" })
	// "Save" is still the button's accessible name (a screen reader gets the
	// full "Save — Synced"), but nothing has been clicked or edited yet, so
	// this is checking the *default*, not a post-action state.
	await expect(saveButton).toHaveAccessibleName("Save — Synced")
	// Sighted users must not see the word "Save" at all here — a manual
	// click was never the mechanism once autosave exists, so the resting
	// visible label is "Synced" (+ a checkmark), never a literal call to
	// save something that's already saved.
	const visibleText = await saveButton.evaluate((el) => {
		function collect(node: Node): string {
			if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? ""
			if (node.nodeType !== Node.ELEMENT_NODE) return ""
			const element = node as Element
			if (element.classList.contains("sr-only")) return ""
			return Array.from(element.childNodes, collect).join("")
		}
		return collect(el).trim()
	})
	expect(visibleText).toBe("✓Synced")
})

test("Start/Stop shows no processing state at all — that's the block-form Save button's job", async ({
	page,
}) => {
	await setUpTracking(page)

	// Real action + a settled sync, same as the Save-button tests above — the
	// difference under test is what the button shows for it: nothing. Only
	// the block-form's own Save button (which covers the same block edits)
	// carries any sync status; Start/Stop stays a plain, static label.
	await page.getByRole("button", { name: "Start" }).click()
	const toggleButton = page.locator(".toggle-button")
	await expect(toggleButton).toHaveAccessibleName("Stop")
	await expect(toggleButton).not.toHaveAttribute("data-busy")
})

test("Book gets the same busy overlay as Save, but keeps its own label — it's the main button for its own form", async ({
	page,
}) => {
	await setUpTracking(page)

	await fillBlock(page, 0, "07:00", "18:00")
	await page.getByRole("button", { name: "Book" }).click()
	// Booking flips straight to the Feierabend landing screen — Book's own
	// sync status has to surface on *that* screen's Back button instead,
	// since the Book button itself is gone the instant the click resolves
	// (see the comment on Back's ActionButtonBody call in app.tsx).
	const backButton = page.getByRole("button", { name: "Back" })
	await expect(backButton).toHaveAccessibleName(/Synced/)
	await expect(backButton).toHaveAttribute("data-busy", "false")
})

test("editing a block row autosaves once focus leaves the row, not the individual field", async ({
	page,
}) => {
	await setUpTracking(page)

	const rows = page.locator(".block-list li")
	const startInput = page.locator('input[aria-label="Start"]').first()
	const endInput = page.locator('input[aria-label="End"]').first()
	const saveButton = page.getByRole("button", { name: "Save" })

	await startInput.fill("07:00")
	// Moving within the same row (start -> end) must not commit yet — a
	// premature commit here is what silently corrupted the very next
	// keystroke (see the row-vs-field autosave granularity in app.tsx). Still
	// just the one (open) row proves nothing's been submitted yet — the Save
	// button's own status can't be used as that signal here, since it reads
	// "Synced" by default the moment autosave exists, before any edit at all.
	await endInput.click()
	await expect(rows).toHaveCount(1)

	await endInput.fill("18:00")
	// Leaving the row (without ever clicking Save) is what commits it.
	await endInput.evaluate((el: HTMLInputElement) => el.blur())

	// The completed block plus the auto-appended trailing empty one — same
	// proof-of-persistence signal fillBlock uses, just reached via autosave
	// instead of the manual Save click.
	await expect(rows).toHaveCount(2)
	await expect(saveButton).toHaveAccessibleName(/Synced/)
})

test("completing a block auto-appends a new one, and Buchen banks the max-overflow to the depot", async ({
	page,
}) => {
	await setUpTracking(page)

	await fillBlock(page, 0, "07:00", "18:00")

	await expect(page.locator(".block-list li")).toHaveCount(2)
	await expect(page.getByText("Depot: 0h 00m")).toBeVisible()

	// 11h worked, but the booking field caps at the 9h55m daily max —
	// submitting it banks exactly the unbookable 1h05m overflow (time
	// between the 7h minimum and the max is booked as-is, not banked).
	await expect(page.locator('input[name="bookingHours"]')).toHaveValue("9")
	await expect(page.locator('input[name="bookingMinutes"]')).toHaveValue("55")
	await expect(page.getByText("Depot after booking: 1h 05m")).toBeVisible()
	await page.getByRole("button", { name: "Book" }).click()

	await expect(page.getByText("Depot: 1h 05m")).toBeVisible()
	// Booking resets the day (proven in unit tests) and, since the reset-to-
	// empty blocks must not read as "haven't started yet" and project a
	// fresh same-day quitting time, lands on the Feierabend landing screen
	// instead of a bogus in-progress view.
	const stat = page.locator(".time-stat--primary")
	await expect(stat).toHaveText("Done for today — see you tomorrow!")
	await expect(stat).toHaveAttribute("data-done", "true")
})

test("the Feierabend screen shows a day summary, and Back undoes the booking", async ({
	page,
}) => {
	await setUpTracking(page)

	await fillBlock(page, 0, "09:00", "17:00")
	await expect(page.getByText("Depot: 0h 00m")).toBeVisible()

	await page.getByRole("button", { name: "Book" }).click()

	// Under the daily max, booked in full — nothing banked or drawn down.
	await expect(page.getByText("Worked: 8h 00m")).toBeVisible()
	await expect(page.getByText("Booked: 8h 00m")).toBeVisible()
	await expect(page.getByText("Depot: 0h 00m")).toBeVisible()

	await page.getByRole("button", { name: "Back" }).click()

	// Undo restores the exact block that was folded into the booking, not
	// just an empty one — and the booking itself is gone from the ledger.
	await expect(page.locator(".block-list li")).toHaveCount(2)
	await expect(page.locator('input[aria-label="Start"]').first()).toHaveValue(
		"09:00",
	)
	await expect(page.locator('input[aria-label="End"]').first()).toHaveValue(
		"17:00",
	)
	await expect(page.getByText("Depot: 0h 00m")).toBeVisible()
	await expect(
		page.getByText("Done for today — see you tomorrow!"),
	).not.toBeVisible()
})

test("quitting time freezes once the minimum is covered and tracking stops, instead of drifting", async ({
	page,
}) => {
	await setUpTracking(page)

	// Exactly the 7h daily minimum, no depot involved — worked alone covers
	// it, and the block is then closed (not running).
	await fillBlock(page, 0, "09:00", "16:00")

	const stat = page.locator(".time-stat--primary")
	const textAfterSave = await stat.textContent()
	// The 1s live-tick interval (app.tsx) re-renders this every second;
	// confirm the text stays exactly the same instead of drifting with real
	// time now that tracking has stopped.
	await page.waitForTimeout(3000)
	await expect(stat).toHaveText(textAfterSave ?? "")
})

test("booking time can't exceed the daily max; native validation blocks submit", async ({
	page,
}) => {
	await setUpTracking(page)

	// Worked well past the daily max, so the max itself — not worked time —
	// is the binding ceiling this test is exercising.
	await fillBlock(page, 0, "07:00", "18:00")

	const bookingHours = page.locator('input[name="bookingHours"]')
	const bookingMinutes = page.locator('input[name="bookingMinutes"]')
	await bookingHours.fill("10")
	await bookingMinutes.fill("0")
	await page.getByRole("button", { name: "Book" }).click()

	// Native constraint validation blocks the submit — the field keeps its
	// (invalid) value instead of the form resetting.
	await expect(bookingHours).toHaveValue("10")
	await expect(bookingHours).toHaveJSProperty(
		"validationMessage",
		"Booking time can't exceed 9h 55m.",
	)

	// Back within range: submit goes through (proven by the sync status
	// appearing on the Feierabend landing's Back button — a blocked submit
	// never fires handleBookDay/syncEngine.sync, so it'd never reach that
	// screen at all).
	await bookingHours.fill("9")
	await bookingMinutes.fill("55")
	await page.getByRole("button", { name: "Book" }).click()
	await expect(page.getByRole("button", { name: "Back" })).toHaveAccessibleName(
		/Synced/,
	)
})

test("a short day's booking time is topped up from the depot, capped at what's available", async ({
	page,
}) => {
	// A fixed, mocked Date so "the next day" below is a real calendar-day
	// jump the app's own Date.now() sees too, not just the typed block
	// times — needed to exercise clearBookingUndo's actual trigger (Start
	// work on a genuinely new day), not just a same-session reload.
	// setFixedTime (not install/setSystemTime) keeps real timers running,
	// since the app's own 1s live-tick interval and this row-editing
	// form's real focus/blur timing both depend on them firing normally.
	await page.clock.setFixedTime(new Date("2026-08-11T10:00:00"))
	await setUpTracking(page)

	// Bank 1h05m of depot: 11h worked, only 9h55m of it fits the daily max.
	await fillBlock(page, 0, "07:00", "18:00")
	await page.getByRole("button", { name: "Book" }).click()
	await expect(page.getByText("Depot: 1h 05m")).toBeVisible()

	// Cross into the next calendar day — the booking's undo snapshot is
	// only kept "until a new day begins" (time-tracking.ts's
	// clearBookingUndo), so starting work below folds it away for good;
	// the 1h05m depot credit itself, being the ledger's own running total,
	// carries over regardless.
	await page.clock.setFixedTime(new Date("2026-08-12T09:00:00"))
	await page.reload()
	await page.getByRole("button", { name: "Start work" }).click()
	await page.getByRole("button", { name: "Stop" }).click()
	// Stop's own discard-and-reset re-render is async (setUpTracking waits
	// on this same signal) — without it, the next fillBlock's fill() can
	// race the pending remount and land in the block's old, about-to-be-
	// replaced input instance.
	await expect(page.getByRole("button", { name: "Start" })).toBeVisible()

	// A short 2h day next — reload so the booking field's default (only set
	// via defaultValue at mount) actually reflects the fresh state, the same
	// way a real user would see it after reopening the app.
	await fillBlock(page, 0, "09:00", "11:00")
	await page.reload()

	const bookingHours = page.locator('input[name="bookingHours"]')
	const bookingMinutes = page.locator('input[name="bookingMinutes"]')
	// Topped up to 2h worked + the 1h05m banked depot = 3h05m, not just the
	// 2h actually worked.
	await expect(bookingHours).toHaveValue("3")
	await expect(bookingMinutes).toHaveValue("5")

	// Can't stretch further than what the depot actually covers.
	await bookingHours.fill("4")
	await expect(bookingHours).toHaveJSProperty(
		"validationMessage",
		"Booking time can't exceed 3h 05m.",
	)

	// Booking the topped-up 3h05m draws the depot back down to 0 — none of
	// the borrowed time was actually worked, so nothing offsets it.
	await bookingHours.fill("3")
	await bookingMinutes.fill("5")
	await expect(page.getByText("Depot after booking: 0h 00m")).toBeVisible()
	await page.getByRole("button", { name: "Book" }).click()
	// Booking with nothing worked since the last reload lands on the "done
	// for today" landing screen — Back undoes it, restoring both the block
	// and the depot to what they were right before this booking.
	await page.getByRole("button", { name: "Back" }).click()
	await expect(page.getByText("Depot: 1h 05m")).toBeVisible()
	await expect(page.locator('input[aria-label="Start"]').first()).toHaveValue(
		"09:00",
	)
})

test("clicking the logo from an example re-resolves the view instead of freezing it", async ({
	page,
}) => {
	// / and /example/:id both render the same top-level <App>, so a soft
	// (frame) navigation between them reuses the same component instance
	// instead of remounting it — the URL-based view must be re-resolved
	// explicitly on navigation, or the page keeps showing the example after
	// the URL has already moved on.
	await page.goto("/example/lunch-break")
	await expect(page.getByText('Demo: simulating "Lunch break"')).toBeVisible()

	await page.click(".app-nav__brand-wrapper a")

	await expect(page).toHaveURL(/\/$/)
	await expect(page.getByText(/Demo: simulating/)).toHaveCount(0)
	await expect(
		page.getByRole("button", { name: "Save and start tracking" }),
	).toBeVisible()
})

test("an example shows its scenario's quitting time and depot, and never syncs", async ({
	page,
}) => {
	await page.goto("/example/depot-credit")
	await expect(page.getByText("Depot: 3h 00m")).toBeVisible()
	await expect(page.getByText(/Quitting time: \d{2}:\d{2}/)).toBeVisible()
	// English page, so an English weekday — whatever the date format setting.
	await expect(page.getByText(/Demo: simulating .* — \w+day, /)).toBeVisible()
	// Example data is in-memory only — no sync status ever appears on any
	// button (their accessible names stay exactly their plain labels).
	await expect(page.getByRole("button", { name: /Sync/ })).toHaveCount(0)
})

test("a past quitting time switches to past tense and a warning color", async ({
	page,
}) => {
	await page.goto("/example/depot-credit")
	const stat = page.locator(".time-stat--primary")
	await expect(stat).toHaveAttribute("data-past", "false")
	await expect(stat).toHaveCSS("color", "rgb(11, 104, 203)")

	await page.goto("/example/past-quitting-time")
	await expect(stat).toHaveText(/Quitting time was: \d{2}:\d{2}/)
	await expect(stat).toHaveAttribute("data-past", "true")
	await expect(stat).toHaveCSS("color", "rgb(154, 103, 0)")
})

test("an example can show the day already booked out, instead of a fresh quitting time", async ({
	page,
}) => {
	await page.goto("/example/done-for-today")
	const stat = page.locator(".time-stat--primary")
	await expect(stat).toHaveText("Done for today — see you tomorrow!")
	await expect(stat).toHaveAttribute("data-done", "true")
})

test("an example can show a fresh morning greeting instead of jumping straight to tracking", async ({
	page,
}) => {
	await page.goto("/example/next-morning")
	await expect(page.getByText("Good morning")).toBeVisible()
	await expect(page.getByRole("button", { name: "Start work" })).toBeVisible()
	// Unlike the real app, an example that's about the greeting itself
	// doesn't get skipStartLanding — but one like depot-credit still does.
	await page.goto("/example/depot-credit")
	await expect(page.getByText(/Quitting time: \d{2}:\d{2}/)).toBeVisible()
})

test("home shows a link to the existing doc, not the tracking screen directly", async ({
	page,
}) => {
	await setUpTracking(page)
	const docUrl = page.url()

	// Simulate the same soft-navigation path as the logo: go elsewhere, then
	// back to / while local data already exists.
	await page.goto("/example/lunch-break")
	await page.click(".app-nav__brand-wrapper a")

	await expect(page).toHaveURL(/\/$/)
	const homeLink = page.getByRole("link", { name: "Go to your time tracking" })
	await expect(homeLink).toBeVisible()
	// Located by its stable class, not its accessible name — the toggle
	// button's name carries a transient sync-status suffix right after a
	// click (e.g. "Stop — Synced"), which a name-based locator would race.
	await expect(page.locator(".toggle-button")).toHaveCount(0)

	await homeLink.click()
	await expect(page).toHaveURL(docUrl)
	// A fresh mount of the tracking screen lands on the greeting landing
	// again — dismiss it the same way setUpTracking does.
	await page.getByRole("button", { name: "Start work" }).click()
	await expect(page.locator(".toggle-button")).toBeVisible()
})

test("home offers a settings link that edits and persists daily minimum/max", async ({
	page,
}) => {
	await setUpTracking(page)

	// Soft-navigate back to / (same reasoning as the logo/home tests above),
	// where settings editing is offered.
	await page.goto("/")
	await page.getByRole("button", { name: "Settings" }).click()

	const dailyMinHours = page.locator('input[name="dailyMinHours"]')
	await expect(dailyMinHours).toHaveValue("7")
	await dailyMinHours.fill("6")
	await page.getByRole("button", { name: "Save" }).click()

	// Back on home; reopening settings must show the persisted value, not
	// the default — proves the save actually reached IndexedDB rather than
	// just updating in-memory view state.
	const homeLink = page.getByRole("link", { name: "Go to your time tracking" })
	await expect(homeLink).toBeVisible()
	await page.getByRole("button", { name: "Settings" }).click()
	await expect(dailyMinHours).toHaveValue("6")

	await page.getByRole("button", { name: "Cancel" }).click()
	await expect(homeLink).toBeVisible()
})

test("clearing local storage requires re-entering the password to unlock", async ({
	page,
}) => {
	await setUpTracking(page)
	const docUrl = page.url()

	// Simulate a fresh browser / cleared cache: wipe the IndexedDB the sync
	// key and plaintext copy live in, then revisit the bookmarkable doc URL.
	await page.evaluate(
		() =>
			new Promise<void>((resolve, reject) => {
				const request = indexedDB.deleteDatabase("clockout")
				request.onsuccess = () => resolve()
				request.onerror = () => reject(request.error)
			}),
	)
	await page.goto(docUrl)
	await expect(
		page.getByText("This browser doesn't have local data for this link."),
	).toBeVisible()

	// A wrong password must surface an error, not silently fail or unlock.
	await page.getByLabel("Password").fill("wrong horse")
	await page.getByRole("button", { name: "Unlock" }).click()
	await expect(page.getByRole("alert")).toHaveText("Wrong password.")

	// The correct password re-derives the same sync key from the doc's salt
	// and decrypts the server copy back into the tracking view.
	await page.getByLabel("Password").fill("correct horse battery")
	await markPage(page)
	await page.getByRole("button", { name: "Unlock" }).click()
	await expect(page).toHaveURL(docUrl)
	// A fresh mount of the tracking screen lands on the greeting landing
	// again — dismiss it the same way setUpTracking does.
	await expect(page.getByRole("button", { name: "Start work" })).toBeVisible()
	// A real document load, not Remix's in-place reload: browsers only offer
	// to save the password after one (see utils/document-reload.ts).
	expect(await isUnreloaded(page)).toBe(false)
	await page.getByRole("button", { name: "Start work" }).click()
	await expect(page.locator(".toggle-button")).toBeVisible()
})

test("pre-rewrite local data (weekly target + event log, no blocks/bookings) starts fresh instead of crashing", async ({
	page,
}) => {
	const id = "legacy-doc"

	// A real v0.2.5 client's IndexedDB record — before the day/block/depot
	// rewrite, `tracking-data` held `{ settings: { weeklyTargetMin }, events }`
	// with no `blocks`/`bookings` at all.
	await page.goto("/")
	await page.evaluate(
		(docId) =>
			new Promise<void>((resolve, reject) => {
				const request = indexedDB.open("clockout", 2)
				request.onupgradeneeded = () => {
					const db = request.result
					if (!db.objectStoreNames.contains("tracking-data")) {
						db.createObjectStore("tracking-data")
					}
					if (!db.objectStoreNames.contains("sync-key")) {
						db.createObjectStore("sync-key")
					}
				}
				request.onsuccess = () => {
					const db = request.result
					const tx = db.transaction("tracking-data", "readwrite")
					tx.objectStore("tracking-data").put(
						{
							id: docId,
							settings: { weeklyTargetMin: 35 * 60, dailyMax: 9 * 60 + 55 },
							events: [{ t: 1700000000, type: "start" }],
						},
						"current",
					)
					tx.oncomplete = () => resolve()
					tx.onerror = () => reject(tx.error)
				}
				request.onerror = () => reject(request.error)
			}),
		id,
	)

	await page.goto(`/d/${id}`)
	// The reset-to-fresh doc still lands on the greeting landing screen first.
	await expect(page.getByRole("button", { name: "Start work" })).toBeVisible()
	await expect(
		page.getByText(
			"This update couldn't carry over your history — starting fresh from today.",
		),
	).toBeVisible()
	await page.getByRole("button", { name: "Start work" }).click()
	await expect(page.getByRole("button", { name: "Stop" })).toBeVisible()
})

// The inline <script type="importmap"> only runs if its nonce matches the
// CSP header's — a mismatch silently breaks hydration of every client entry.
test("CSP header nonce matches the import map's, fresh per request", async ({
	page,
}) => {
	const nonces: string[] = []
	for (let i = 0; i < 2; i++) {
		const res = await page.goto("/")
		const headers = res?.headers() ?? {}
		const header = headers["content-security-policy"] ?? ""
		expect(header).toContain("default-src 'self'")
		expect(header).toContain("frame-ancestors 'none'")
		expect(headers["x-frame-options"]).toBe("DENY")
		expect(headers["x-content-type-options"]).toBe("nosniff")
		expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin")
		const nonce = /'nonce-([^']+)'/.exec(header)?.[1]
		expect(nonce).toBeTruthy()
		// The browser hides nonce attributes from getAttribute(); use .nonce.
		const mapNonce = await page
			.locator('script[type="importmap"]')
			.first()
			.evaluate((el) => (el as HTMLScriptElement).nonce)
		expect(mapNonce).toBe(nonce)
		nonces.push(nonce ?? "")
	}
	expect(nonces[0]).not.toBe(nonces[1])
})

// /about has no client entry; a soft navigation onto an example adds App's
// import map at runtime, which must also pass the CSP (a violation is a
// console error, so the page fixture's console guard fails this test).
test("soft navigation from About onto an example hydrates under the CSP", async ({
	page,
}) => {
	await page.goto("/about")
	// Survives only a soft navigation; a full page load would reset it.
	await page.evaluate(() => {
		;(window as { softNav?: boolean }).softNav = true
	})
	await page.locator(".about-examples a").first().click()
	await expect(page).toHaveURL(/\/example\//)
	await expect(page.locator(".block-list")).toBeVisible()
	expect(
		await page.evaluate(() => (window as { softNav?: boolean }).softNav),
	).toBe(true)
})

// csp() only adds its header to HTML documents; the other security headers
// come from server.ts and apply to every response.
test("static files carry the security headers too", async ({ request }) => {
	const res = await request.get("/favicon.svg")
	expect(res.status()).toBe(200)
	expect(res.headers()["x-content-type-options"]).toBe("nosniff")
	expect(res.headers()["x-frame-options"]).toBe("DENY")
})

test("the version in the footer opens the changelog inside the app", async ({
	page,
	request,
}) => {
	const { version } = (await (await request.get("/api/version")).json()) as {
		version: string
	}
	await page.goto("/about")
	await page.getByRole("link", { name: `v${version}` }).click()
	await expect(page).toHaveURL(/\/changelog$/)
	await expect(page.getByRole("heading", { level: 1 })).toHaveText("Changelog")
	await expect(
		page.getByRole("heading", { level: 2 }).filter({ hasText: version }),
	).toBeVisible()
})

// Production asset URLs carry a content hash and are immutable; the service
// worker precaches every one of them on install (GET /api/precache).
test("scripts and styles are fingerprinted, immutable and precached", async ({
	page,
	request,
}) => {
	const response = await page.goto("/")
	const html = (await response?.text()) ?? ""
	const assetUrls = [...html.matchAll(/(?:href|src)="(\/assets\/[^"]+)"/g)].map(
		(m) => m[1],
	)
	expect(assetUrls.length).toBeGreaterThan(2)
	for (const url of assetUrls) expect(url).toMatch(/\.@[\w-]+\.\w+$/)

	const css = await request.get(assetUrls.find((u) => u.endsWith(".css")) ?? "")
	expect(css.headers()["cache-control"]).toContain("immutable")
	const sw = await request.get("/sw.js")
	expect(sw.headers()["cache-control"]).toBe("no-cache")

	const { assets } = (await (await request.get("/api/precache")).json()) as {
		assets: string[]
	}
	for (const url of assetUrls) expect(assets).toContain(url)
	await page.waitForFunction(async () => {
		const reg = await navigator.serviceWorker.getRegistration()
		return reg?.active?.state === "activated"
	})
	await expect
		.poll(async () =>
			page.evaluate(async (expected) => {
				const cache = await caches.open((await caches.keys())[0])
				const cached = new Set(
					(await cache.keys()).map((r) => new URL(r.url).pathname),
				)
				return expected.filter((url) => !cached.has(url))
			}, assets),
		)
		.toEqual([])
})

// A weak connection: requests hang instead of failing. Scripts and styles
// must come from the cache without waiting, so tracking stays usable.
test("the tracking screen opens instantly even when the network hangs", async ({
	page,
	context,
}) => {
	await setUpTracking(page)
	await page.waitForFunction(async () => {
		const reg = await navigator.serviceWorker.getRegistration()
		return reg?.active?.state === "activated"
	})
	await page.reload({ waitUntil: "networkidle" })

	// Every script/stylesheet request — from the page or the service worker —
	// stalls far longer than the test allows.
	await context.route("**/assets/**", async (route) => {
		await new Promise((r) => setTimeout(r, 20_000))
		await route.continue().catch(() => {})
	})
	const started = Date.now()
	await page.reload({ waitUntil: "load", timeout: 5000 })
	expect(Date.now() - started).toBeLessThan(2000)
	await expect(page.locator(".toggle-button")).toBeVisible()
	await context.unrouteAll({ behavior: "ignoreErrors" })
})

// Simulates what a deploy looks like from an open tab: the new service
// worker posts SW_UPDATED, later the user switches away and comes back.
async function announceUpdate(page: Page) {
	await page.evaluate(() =>
		navigator.serviceWorker.dispatchEvent(
			new MessageEvent("message", { data: { type: "SW_UPDATED" } }),
		),
	)
}

async function returnToTab(page: Page) {
	await page.evaluate(() => {
		Object.defineProperty(document, "visibilityState", {
			configurable: true,
			get: () => "visible",
		})
		document.dispatchEvent(new Event("visibilitychange"))
	})
}

async function markPage(page: Page) {
	await page.evaluate(() => {
		;(window as { unreloaded?: boolean }).unreloaded = true
	})
}

const isUnreloaded = (page: Page) =>
	page.evaluate(() => (window as { unreloaded?: boolean }).unreloaded === true)

test("a new version applies silently when the user comes back, with no banner", async ({
	page,
}) => {
	await page.goto("/about")
	await markPage(page)
	await announceUpdate(page)
	await expect(page.getByRole("status")).toHaveCount(0)
	expect(await isUnreloaded(page)).toBe(true)

	const reloaded = page.waitForEvent("load")
	await returnToTab(page)
	await reloaded
	expect(await isUnreloaded(page)).toBe(false)
	await expect(page.getByRole("status")).toHaveCount(0)
})

test("a pending update waits while a field holds unsaved text", async ({
	page,
}) => {
	await page.goto("/")
	await markPage(page)
	await announceUpdate(page)
	await page.getByLabel("Password", { exact: true }).fill("half typed")
	await returnToTab(page)
	await page.waitForTimeout(300)
	expect(await isUnreloaded(page)).toBe(true)
	await expect(page.getByLabel("Password", { exact: true })).toHaveValue(
		"half typed",
	)

	// Focused but empty: nothing to lose, so the update applies.
	await page.getByLabel("Password", { exact: true }).fill("")
	const reloaded = page.waitForEvent("load")
	await returnToTab(page)
	await reloaded
	expect(await isUnreloaded(page)).toBe(false)
})

test("the coffee button opens a popover that pays with Wero, QR code on desktop only", async ({
	page,
}) => {
	const qrRequests: string[] = []
	page.on("request", (request) => {
		if (request.url().includes("wero-qr")) qrRequests.push(request.url())
	})
	await page.setViewportSize({ width: 390, height: 800 })
	await page.goto("/about")
	const popover = page.locator("#coffee")
	await expect(popover).toBeHidden()

	// One word on phones, so the label stays on one line.
	const button = page.getByRole("button", { name: "Buy a coffee" })
	await expect(button.getByText("Coffee", { exact: true })).toBeVisible()
	await expect(button.getByText("Buy a coffee")).toBeHidden()
	await button.click()
	await expect(popover).toBeVisible()
	await expect(
		popover.getByRole("link", { name: "Pay with Wero" }),
	).toHaveAttribute("href", /^https:\/\/share\.wero-wallet\.eu\//)
	await expect(popover.getByText("Jochen Probst")).toBeVisible()
	await expect(popover.getByRole("img")).toBeHidden()
	expect(qrRequests).toEqual([])
	await page.keyboard.press("Escape")
	await expect(popover).toBeHidden()

	await page.setViewportSize({ width: 1280, height: 800 })
	await page.getByRole("button", { name: "Buy a coffee" }).click()
	await expect(
		popover.getByRole("img", { name: "QR code to pay with Wero" }),
	).toBeVisible()
	await popover.getByRole("button", { name: "Close" }).click()
	await expect(popover).toBeHidden()
})

// The current page's URL can be the key to somebody's data, so the footer's
// button must always send the app's start page.
test("recommending the app sends its start page, never the current one", async ({
	page,
}) => {
	await page.addInitScript(() => {
		Object.defineProperty(navigator, "share", {
			configurable: true,
			value: async (data: ShareData) => {
				;(window as { shared?: ShareData }).shared = data
			},
		})
	})
	await setUpTracking(page)
	await page.getByRole("button", { name: "Recommend this app" }).click()
	const popover = page.locator("#share-app")
	await expect(
		popover.getByText("You only share the app, not your times."),
	).toBeVisible()
	await popover.getByRole("button", { name: "Send link" }).click()
	const shared = await page.evaluate(
		() => (window as { shared?: ShareData }).shared,
	)
	expect(shared?.url).toBe("https://rs-de-clockout.fly.dev")
})

test("without a share sheet, recommending the app copies the link", async ({
	page,
}) => {
	await page.addInitScript(() => {
		Object.defineProperty(navigator, "share", { value: undefined })
		Object.defineProperty(navigator, "clipboard", {
			value: {
				writeText: async (text: string) => {
					;(window as { copied?: string }).copied = text
				},
			},
		})
	})
	await page.goto("/about")
	await page.getByRole("button", { name: "Recommend this app" }).click()
	const popover = page.locator("#share-app")
	await popover.getByRole("button", { name: "Send link" }).click()
	await expect(popover.getByRole("status")).toHaveText("Link copied!")
	expect(
		await page.evaluate(() => (window as { copied?: string }).copied),
	).toBe("https://rs-de-clockout.fly.dev")
})

// § 25 TDDDG: showing the hint must not store anything, only the user's
// reaction to it may.
for (const reaction of ["Close", "Install"]) {
	test(`the install hint is remembered only after "${reaction}"`, async ({
		page,
	}) => {
		await setUpTracking(page)
		const stored = () =>
			page.evaluate(() => localStorage.getItem("co-install-prompted"))
		const offerInstall = () =>
			page.evaluate(() => {
				const event = new Event("beforeinstallprompt", { cancelable: true })
				window.dispatchEvent(Object.assign(event, { prompt: async () => {} }))
			})
		const hint = page
			.getByRole("status")
			.filter({ hasText: "Add to your homescreen for quick access" })

		// Waits for the listener: a dispatched event is lost before that.
		await expect(async () => {
			await offerInstall()
			await expect(hint).toBeVisible({ timeout: 500 })
		}).toPass()
		expect(await stored()).toBeNull()

		await hint.getByRole("button", { name: reaction }).click()
		await expect(hint).toBeHidden()
		expect(await stored()).toBe("1")
	})
}

test.describe("install hint on an iPhone", () => {
	test.use({
		userAgent:
			"Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1",
		viewport: { width: 320, height: 640 },
	})

	test("is remembered only once closed, and fits the screen", async ({
		page,
	}) => {
		await setUpTracking(page)
		const stored = () =>
			page.evaluate(() => localStorage.getItem("co-install-prompted"))
		const hint = page
			.getByRole("status")
			.filter({ hasText: "Add to Home Screen" })

		await page.reload()
		await expect(hint).toBeVisible()
		expect(await stored()).toBeNull()
		const box = await hint.boundingBox()
		expect(box?.x).toBeGreaterThanOrEqual(0)
		expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(320)

		await hint.getByRole("button", { name: "Close" }).click()
		await expect(hint).toBeHidden()
		expect(await stored()).toBe("1")
		await page.reload({ waitUntil: "networkidle" })
		await expect(hint).toBeHidden()
	})
})
