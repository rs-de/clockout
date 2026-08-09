import { nanoid } from "nanoid"
import { clientEntry, type Handle, on, type RemixNode } from "remix/ui"

import { formatClockTime, formatWeekdayName } from "../utils/date-format.ts"
import {
	buildExampleData,
	type Example,
	findExample,
	resolvePretendNow,
} from "../utils/examples.ts"
import {
	createTranslator,
	DEFAULT_LANG,
	type Lang,
	type Translator,
} from "../utils/i18n.ts"
import {
	loadSyncKey,
	loadTrackingData,
	saveSyncKey,
	saveTrackingData,
} from "../utils/local-store.ts"
import { createSyncEngine } from "../utils/sync-engine.ts"
import {
	applyBlockEdits,
	type Block,
	bookDay,
	createTrackingData,
	type DateFormat,
	formatDuration,
	isCurrentTrackingData,
	previewDepotAfterBooking,
	startBlock,
	stopBlock,
	summarize,
	type TrackingData,
} from "../utils/time-tracking.ts"
import {
	decryptTrackingData,
	deriveTrackingKey,
	deserializeEncryptedDocument,
	type SerializedEncryptedDocument,
	type TrackingSyncKey,
} from "../utils/tracking-document.ts"

type View =
	| { kind: "loading" }
	// `id` is pre-generated (not just picked at submit time) so it can sit in
	// a hidden autocomplete="username" field from the first render — letting
	// password managers key the saved password to this doc from the start.
	| { kind: "setup"; id: string }
	| { kind: "unlock"; id: string; error?: string }
	// The home route (/) itself: local data already exists, but / is a
	// landing page, not the tracking screen — it only links to the
	// bookmarkable /d/:id, which is where "tracking" actually renders.
	| { kind: "home"; data: TrackingData }
	// Editing the global daily minimum/max/date format for an existing doc —
	// reached from "home", returns there on save or cancel.
	| { kind: "settings"; data: TrackingData }
	| { kind: "tracking"; data: TrackingData }
	// In-memory only — see app/utils/examples.ts. `offsetMs` is the fixed
	// gap between the example's pretend "now" and the real clock, captured
	// once at load so the pretend clock still ticks forward live.
	| { kind: "example"; data: TrackingData; example: Example; offsetMs: number }

const DOC_URL_PATTERN = /^\/d\/([A-Za-z0-9_-]+)$/
const EXAMPLE_URL_PATTERN = /^\/example\/([a-z0-9-]+)$/

function readDocIdFromUrl(): string | null {
	return DOC_URL_PATTERN.exec(window.location.pathname)?.[1] ?? null
}

function readExampleIdFromUrl(): string | null {
	return EXAMPLE_URL_PATTERN.exec(window.location.pathname)?.[1] ?? null
}

/**
 * The real UI path is already fully constrained by each field's own
 * `min`/`max`/`type="number"` — the browser blocks submission entirely for
 * an out-of-range or non-numeric value (native constraint validation runs
 * before the submit event even fires). This guards the one path that
 * bypasses that: FormData built or edited outside the real form (devtools,
 * a future regression). Without it, a non-numeric field yields `NaN`,
 * which would get permanently written into persisted settings or a
 * booking, poisoning every total that reads it from then on.
 */
function readMinutes(
	formData: FormData,
	hoursField: string,
	minutesField: string,
): number {
	const hours = Number(formData.get(hoursField))
	const minutes = Number(formData.get(minutesField))
	if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return 0
	return hours * 60 + minutes
}

/** `null` renders as an empty `<input type="time">`. */
function timeInputValue(sec: number | null): string {
	if (sec === null) return ""
	const d = new Date(sec * 1000)
	return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`
}

/**
 * Resolves an `<input type="time">`'s `"HH:MM"` value against `nowSec`'s
 * calendar day — blocks are always today's (requirement #7 drops the old
 * per-day catch-up flow entirely), so there's no other day to anchor to. An
 * empty value (the field was cleared) resolves to `null`, unsetting the field.
 */
function parseTimeInput(value: string, nowSec: number): number | null {
	if (!value) return null
	const [hours, minutes] = value.split(":").map(Number)
	const d = new Date(nowSec * 1000)
	d.setHours(hours ?? 0, minutes ?? 0, 0, 0)
	return Math.floor(d.getTime() / 1000)
}

/** `FormData.get()` returns `null` for a field that isn't present at all —
 * read as `""` instead, so `parseTimeInput` treats it the same as an
 * intentionally cleared field rather than the literal string `"null"`. */
function formTimeValue(formData: FormData, name: string): string {
	const value = formData.get(name)
	return typeof value === "string" ? value : ""
}

function buildExampleView(example: Example): View {
	const realNow = new Date()
	const data = buildExampleData(example, realNow)
	const offsetMs =
		resolvePretendNow(example, realNow).getTime() - realNow.getTime()
	return { kind: "example", data, example, offsetMs }
}

// Every mutating action's own submit button carries its status (busy while
// saving/syncing, a brief "synced" confirmation, or a sticky error) instead
// of a separate status line elsewhere on the page — see `ActionButtonBody`.
// `"toggle"` (not "start"/"stop") is the one stable key for the Start/Stop
// button: since the button's own label already flips to whichever action
// clicking it would perform *next*, keying status by the action that was
// just invoked would mismatch the label the instant the toggle flips.
// Setup/unlock/settings submits aren't in this set — each of those
// immediately navigates away (to /d/:id or back to the home view) before
// any sync status could ever be seen on the button, so they keep their
// full-page loading spinner instead.
type ActionName = "toggle" | "saveBlocks" | "book"
type ActionStatus = "idle" | "pending" | "busy" | "synced" | "error"

function actionStatusText(status: ActionStatus, t: Translator): string | null {
	switch (status) {
		case "pending":
			return t("Unsaved changes")
		case "busy":
			return t("Syncing...")
		case "synced":
			return t("Synced")
		case "error":
			return t("Sync failed (offline?)")
		case "idle":
			return null
	}
}

/**
 * Renders a submit button's content: the label never changes (so the
 * button's hit target/meaning stays stable), an icon is prepended for
 * non-idle status, and a visually-hidden span appends the status in words —
 * so a screen reader announces e.g. "Save — Synced" while sighted users see
 * just a small icon next to the label, not a second line of text.
 */
function ActionButtonBody({
	status,
	label,
	t,
}: {
	status: ActionStatus
	label: string
	t: Translator
}): RemixNode {
	const statusText = actionStatusText(status, t)
	return (
		<>
			{status === "pending" && (
				<span class="btn-status-dot" aria-hidden="true" />
			)}
			{status === "busy" && <span class="spinner" aria-hidden="true" />}
			{status === "synced" && (
				<span class="btn-status-check" aria-hidden="true">
					✓
				</span>
			)}
			{status === "error" && (
				<span class="btn-status-warn" aria-hidden="true">
					!
				</span>
			)}
			{label}
			{statusText && <span class="sr-only"> — {statusText}</span>}
		</>
	)
}

/**
 * Cross-field match isn't expressible via native HTML attributes, so this is
 * the one thing that needs a JS assist — via the Constraint Validation API
 * rather than app state, so the browser still owns *when* to surface it
 * (on submit attempt, same as `required`) and there's no "have we shown the
 * error yet" flag to keep in sync.
 */
function syncPasswordMatchValidity(
	form: HTMLFormElement | null,
	t: Translator,
) {
	if (!form) return
	const password = form.elements.namedItem("password") as HTMLInputElement
	const repeat = form.elements.namedItem("passwordRepeat") as HTMLInputElement
	repeat.setCustomValidity(
		password.value === repeat.value ? "" : t("Passwords don't match"),
	)
}

/**
 * Same reasoning as `syncPasswordMatchValidity` above: the effective cap
 * isn't expressible via the hours/minutes inputs' own `min`/`max`, since the
 * constraint is on their *combined* total, not either field alone (a 23h max
 * on the hours field alone would still let e.g. 9h55m tip over to 10h00m).
 *
 * `maxBookingSec` is the caller's already-computed `min(dailyMax, workedSec
 * + depotAvailable)` — not just the daily max — since a short day can only
 * be topped up as far as the depot actually covers (see
 * `defaultBookingSec`/`bookDay` in time-tracking.ts).
 */
function syncBookingTimeValidity(
	form: HTMLFormElement | null,
	maxBookingSec: number,
	t: Translator,
) {
	if (!form) return
	const hours = form.elements.namedItem("bookingHours") as HTMLInputElement
	const minutes = form.elements.namedItem("bookingMinutes") as HTMLInputElement
	const totalSec =
		(Number(hours.value) || 0) * 3600 + (Number(minutes.value) || 0) * 60
	const message =
		totalSec > maxBookingSec
			? t("Booking time can't exceed {max}.", {
					max: formatDuration(maxBookingSec),
				})
			: ""
	hours.setCustomValidity(message)
	minutes.setCustomValidity(message)
}

/**
 * Live "what would this booking do to the depot" line under the booking
 * inputs — reads the form directly and writes the preview text via the DOM,
 * same as `syncBookingTimeValidity` above, so typing doesn't trigger a full
 * re-render.
 */
function syncBookingDepotPreview(
	form: HTMLFormElement | null,
	data: TrackingData,
	nowSec: number,
	t: Translator,
) {
	if (!form) return
	const hours = form.elements.namedItem("bookingHours") as HTMLInputElement
	const minutes = form.elements.namedItem("bookingMinutes") as HTMLInputElement
	const bookingSec =
		(Number(hours.value) || 0) * 3600 + (Number(minutes.value) || 0) * 60
	const preview = form.querySelector<HTMLParagraphElement>(
		"#booking-depot-preview",
	)
	if (!preview) return
	preview.textContent = t("Depot after booking: {duration}", {
		duration: formatDuration(
			previewDepotAfterBooking(data, bookingSec, nowSec),
		),
	})
}

// Explicitly asks Chrome-family browsers to offer saving this password,
// instead of leaning on their heuristics for a form that never navigates
// (see handleSetupSubmit/handleUnlockSubmit, which do navigate now, but
// this is the more reliable signal where it's supported). Safari doesn't
// implement PasswordCredential at all, so this is a no-op there —
// feature-detected and best-effort, never throws.
async function storePasswordCredential(id: string, password: string) {
	if (typeof PasswordCredential === "undefined") return
	try {
		await navigator.credentials.store(
			new PasswordCredential({ id, password, name: id }),
		)
	} catch {
		// Ignored — e.g. the user already declined once for this id.
	}
}

function delay(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms))
}

// Safari/WebKit-only: focusing a number input by click still lets the native
// mouseup that follows place the caret at the click position afterward,
// silently collapsing the selection `.select()` just made on focus (Tab
// focus has no such mouseup, so it's unaffected there). Track "just focused
// by this click" per element and re-assert the selection once on the
// following mouseup only, so a later click on an already-focused field still
// positions the caret normally instead of re-selecting everything.
const justFocusedByClick = new WeakSet<HTMLInputElement>()

function selectOnFocus(input: HTMLInputElement) {
	justFocusedByClick.add(input)
	input.select()
}

function reassertSelectOnMouseUp(input: HTMLInputElement, event: Event) {
	if (!justFocusedByClick.has(input)) return
	justFocusedByClick.delete(input)
	event.preventDefault()
	input.select()
}

export interface AppProps {
	lang?: Lang
}

export const App = clientEntry(
	import.meta.url,
	function App(handle: Handle<AppProps>) {
		let view: View = { kind: "loading" }

		// Fixed for the component's lifetime — resolved once server-side per
		// request (see controller.tsx) and never changes mid-session.
		const t = createTranslator(handle.props.lang ?? DEFAULT_LANG)

		// Set once setup/unlock succeeds, and persisted via saveSyncKey so a
		// later reload can rehydrate it below without asking for the password
		// again — only a fresh browser/cleared storage needs to unlock.
		let sessionKey: TrackingSyncKey | null = null

		// Which action's submit button currently owns the sync-status display
		// (see `actionStatus` below) — always the most recently invoked one, so
		// an in-flight/settled status never lingers on a button whose action it
		// doesn't belong to. Set only *after* the local save (IndexedDB write)
		// resolves, right beside the `handle.update()` at each call site below
		// — never before — so a button's status can't render ahead of what's
		// actually durably persisted (a reload right after clicking must never
		// race the write). `revertTimer` fades a "synced" confirmation back to
		// the plain label after a couple seconds instead of leaving it stuck.
		let lastAction: ActionName | null = null
		let revertTimer: ReturnType<typeof setTimeout> | null = null

		function beginAction(action: ActionName) {
			if (revertTimer !== null) {
				clearTimeout(revertTimer)
				revertTimer = null
			}
			lastAction = action
		}

		function actionStatus(action: ActionName): ActionStatus {
			if (lastAction !== action) return "idle"
			switch (syncEngine.getStatus()) {
				case "syncing":
					return "busy"
				case "synced":
					return "synced"
				case "error":
					return "error"
				case "idle":
					return "idle"
			}
		}

		function onSyncUpdate() {
			handle.update()
			if (syncEngine.getStatus() === "synced" && revertTimer === null) {
				revertTimer = setTimeout(() => {
					revertTimer = null
					lastAction = null
					handle.update()
				}, 1800)
			}
		}

		const syncEngine = createSyncEngine(onSyncUpdate)

		// Set once, for the rest of this session, the moment a pre-rewrite
		// document (see isCurrentTrackingData) is replaced with a fresh one —
		// read by the tracking view below so the reset isn't silent. A reload
		// never re-triggers it: by the time this is set, the replacement is
		// already the one saved to storage.
		let legacyDataReset = false

		// Reads the current URL and resolves which view it maps to. Not just a
		// one-shot mount-time check: a soft (frame) navigation — e.g. clicking
		// the logo from an /example/:id page back to / — reuses this exact
		// component instance rather than remounting it, since both routes
		// render the same <App>. Without re-running this on every such
		// navigation, `view` stays frozen on whatever it resolved to at true
		// mount while the URL (and browser history) moves on underneath it —
		// the page looks like clicking the link did nothing.
		async function resolveView(signal: AbortSignal) {
			// An example URL always wins, even over existing real local data —
			// it's never written to storage, so showing it can't lose anything,
			// and a user who explicitly opened the link should see it.
			const exampleId = readExampleIdFromUrl()
			const example = exampleId ? findExample(exampleId) : undefined
			if (example) {
				view = buildExampleView(example)
				handle.update()
				return
			}

			let data = await loadTrackingData()
			if (signal.aborted) return
			if (data && !isCurrentTrackingData(data)) {
				data = createTrackingData(undefined, data.id)
				await saveTrackingData(data)
				legacyDataReset = true
			}
			if (data) {
				// / is a landing page, not the tracking screen itself — only
				// /d/:id (the bookmarkable URL setup already redirects to) shows
				// the real thing.
				view =
					window.location.pathname === "/"
						? { kind: "home", data }
						: { kind: "tracking", data }
				sessionKey = (await loadSyncKey()) ?? null
			} else {
				const id = readDocIdFromUrl()
				view = id ? { kind: "unlock", id } : { kind: "setup", id: nanoid() }
			}
			handle.update()
		}

		handle.queueTask((signal) => resolveView(signal))

		// Keeps the always-visible quitting-time estimate live. Browser-only: on
		// the server this timer would outlive the one-shot SSR render and crash
		// the process.
		if (typeof window !== "undefined") {
			const interval = setInterval(() => handle.update(), 1000)
			handle.signal.addEventListener("abort", () => {
				clearInterval(interval)
				if (revertTimer !== null) clearTimeout(revertTimer)
			})
			syncEngine.init(handle.signal)

			handle.frames.top.addEventListener(
				"reloadComplete",
				() => {
					view = { kind: "loading" }
					handle.update()
					handle.queueTask((signal) => resolveView(signal))
				},
				{ signal: handle.signal },
			)
		}

		async function handleSetupSubmit(formData: FormData, id: string) {
			// Show progress immediately, before any async work — otherwise the
			// form stays fully interactive through several awaits (including
			// PBKDF2 key derivation), long enough that a quick tap on Share
			// could still capture "/" as the install target instead of the
			// /d/:id this all ends up navigating to.
			view = { kind: "loading" }
			handle.update()

			const password = String(formData.get("password") ?? "")
			const data = createTrackingData(
				{
					dailyMinimum: readMinutes(
						formData,
						"dailyMinHours",
						"dailyMinMinutes",
					),
					dailyMax: readMinutes(formData, "dailyMaxHours", "dailyMaxMinutes"),
					dateFormat: (formData.get("dateFormat") as DateFormat | null) ?? "de",
				},
				id,
			)
			await saveTrackingData(data)
			sessionKey = await deriveTrackingKey(password)
			await saveSyncKey(sessionKey)

			await Promise.all([
				// Bounded: a real navigation kills any pending fetch anyway once
				// we leave, so don't let a hung request hold up setup
				// indefinitely. If the push hasn't landed by then, the next
				// Start/Stop/Buchen action retries it the same as any other
				// interrupted sync.
				Promise.race([syncEngine.sync(data, sessionKey), delay(2000)]),
				storePasswordCredential(data.id, password),
			])

			// Real navigation (not history.replaceState + in-place view swap)
			// so Safari/Chrome recognize this as a completed form submission
			// and offer to save the password — safe because saveSyncKey()
			// above already persisted what resolveView() needs to rehydrate
			// straight into the tracking view on the next load, no re-prompt.
			window.location.assign(`/d/${data.id}`)
		}

		async function handleUnlockSubmit(id: string, unlockPassword: string) {
			view = { kind: "loading" }
			handle.update()

			const response = await fetch(`/sync/${encodeURIComponent(id)}`)
			if (!response.ok) {
				view = { kind: "unlock", id, error: t("No data found for this link.") }
				handle.update()
				return
			}

			const serialized = (await response.json()) as SerializedEncryptedDocument
			const doc = deserializeEncryptedDocument(serialized)
			try {
				const syncKey = await deriveTrackingKey(unlockPassword, doc.salt)
				let data = await decryptTrackingData(doc, syncKey)
				if (!isCurrentTrackingData(data)) {
					data = createTrackingData(undefined, data.id)
					legacyDataReset = true
				}
				await saveTrackingData(data)
				await saveSyncKey(syncKey)
			} catch {
				view = { kind: "unlock", id, error: t("Wrong password.") }
				handle.update()
				return
			}

			// Real navigation, same reasoning as handleSetupSubmit above — safe
			// here too since saveSyncKey() already persisted what resolveView()
			// needs to rehydrate straight back into the tracking view.
			await storePasswordCredential(id, unlockPassword)
			window.location.reload()
		}

		async function handleSettingsSubmit(
			data: TrackingData,
			formData: FormData,
		) {
			data.settings = {
				dailyMinimum: readMinutes(formData, "dailyMinHours", "dailyMinMinutes"),
				dailyMax: readMinutes(formData, "dailyMaxHours", "dailyMaxMinutes"),
				dateFormat: (formData.get("dateFormat") as DateFormat | null) ?? "de",
			}
			await saveTrackingData(data)
			view = { kind: "home", data }
			handle.update()
			if (sessionKey) void syncEngine.sync(data, sessionKey)
		}

		async function handleStart(data: TrackingData) {
			data.blocks = startBlock(data.blocks, Math.floor(Date.now() / 1000))
			await saveTrackingData(data)
			beginAction("toggle")
			handle.update()
			if (sessionKey) void syncEngine.sync(data, sessionKey)
		}

		async function handleStop(data: TrackingData) {
			data.blocks = stopBlock(data.blocks, Math.floor(Date.now() / 1000))
			await saveTrackingData(data)
			beginAction("toggle")
			handle.update()
			if (sessionKey) void syncEngine.sync(data, sessionKey)
		}

		async function handleBlockFormSubmit(
			data: TrackingData,
			edits: Array<{ start: number | null; end: number | null }>,
		) {
			data.blocks = applyBlockEdits(data.blocks, edits)
			await saveTrackingData(data)
			beginAction("saveBlocks")
			handle.update()
			if (sessionKey) void syncEngine.sync(data, sessionKey)
		}

		async function handleBookDay(data: TrackingData, bookingSec: number) {
			const booked = bookDay(data, bookingSec, Math.floor(Date.now() / 1000))
			data.blocks = booked.blocks
			data.bookings = booked.bookings
			await saveTrackingData(data)
			beginAction("book")
			handle.update()
			if (sessionKey) void syncEngine.sync(data, sessionKey)
		}

		// Example handlers mirror the real ones above but stay in-memory only —
		// no saveTrackingData, no syncToServer — since example data is strictly
		// throwaway (see app/utils/examples.ts).
		function handleExampleStart(data: TrackingData, now: Date) {
			data.blocks = startBlock(data.blocks, Math.floor(now.getTime() / 1000))
			handle.update()
		}

		function handleExampleStop(data: TrackingData, now: Date) {
			data.blocks = stopBlock(data.blocks, Math.floor(now.getTime() / 1000))
			handle.update()
		}

		function handleExampleBlockFormSubmit(
			data: TrackingData,
			edits: Array<{ start: number | null; end: number | null }>,
		) {
			data.blocks = applyBlockEdits(data.blocks, edits)
			handle.update()
		}

		function handleExampleBookDay(
			data: TrackingData,
			bookingSec: number,
			now: Date,
		) {
			const booked = bookDay(data, bookingSec, Math.floor(now.getTime() / 1000))
			data.blocks = booked.blocks
			data.bookings = booked.bookings
			handle.update()
		}

		return () => {
			if (view.kind === "loading")
				return (
					<div class="loading-screen" role="status" aria-label={t("Loading")}>
						<div class="spinner" aria-hidden="true" />
					</div>
				)

			if (view.kind === "unlock") {
				const { id, error } = view

				return (
					<form
						class="form-card"
						mix={on("submit", (event) => {
							event.preventDefault()
							const formData = new FormData(event.currentTarget)
							void handleUnlockSubmit(
								id,
								String(formData.get("password") ?? ""),
							)
						})}
					>
						<h1>ClockOut</h1>
						<p class="form-intro">
							{t("This browser doesn't have local data for this link.")}
						</p>
						{/* Not user-facing — lets password managers key the saved
						password to this specific doc instead of just the domain. */}
						<input
							class="sr-only"
							name="username"
							type="text"
							autoComplete="username"
							defaultValue={id}
							tabIndex={-1}
							aria-hidden="true"
						/>
						<label class="form-field">
							{t("Password")}
							<input
								name="password"
								type="password"
								autoComplete="current-password"
								required
							/>
						</label>
						{error && (
							<p class="field-error" role="alert">
								{error}
							</p>
						)}
						<button
							type="submit"
							name="_action"
							value="unlock"
							class="btn btn-primary"
						>
							{t("Unlock")}
						</button>
					</form>
				)
			}

			if (view.kind === "setup") {
				const { id } = view

				return (
					<form
						class="form-card"
						mix={on("submit", (event) => {
							event.preventDefault()
							void handleSetupSubmit(new FormData(event.currentTarget), id)
						})}
					>
						<h1>ClockOut</h1>

						<p class="form-intro">
							{t(
								"Set a password to encrypt your data before it's synced online — only you can unlock it. You'll only need to enter it again if your browser cache is cleared or you open the link to your ClockOut on another device. Recommendation: use a password manager!",
							)}
						</p>

						{/* Not user-facing — lets password managers key the saved
						password to this specific doc instead of just the domain,
						so a later visit to /d/:id (see the unlock form above)
						autofills the right one. */}
						<input
							class="sr-only"
							name="username"
							type="text"
							autoComplete="username"
							defaultValue={id}
							tabIndex={-1}
							aria-hidden="true"
						/>

						<label class="form-field">
							{t("Password")}
							<input
								name="password"
								type="password"
								autoComplete="new-password"
								required
								// This password is the only thing protecting synced data —
								// the server stores the ciphertext at an unauthenticated,
								// publicly reachable URL (see sync/controller.tsx) and never
								// checks it, so a weak password is the one remaining line of
								// defense against anyone who obtains that URL. Only enforced
								// here at creation, not on the unlock form — that must keep
								// accepting whatever password an existing doc was already set
								// up with.
								minLength={8}
								maxLength={128}
								mix={on("input", (event) => {
									syncPasswordMatchValidity(event.currentTarget.form, t)
								})}
							/>
						</label>

						<label class="form-field">
							{t("Repeat password")}
							<input
								name="passwordRepeat"
								type="password"
								autoComplete="new-password"
								required
								minLength={8}
								maxLength={128}
								mix={on("input", (event) => {
									syncPasswordMatchValidity(event.currentTarget.form, t)
								})}
							/>
						</label>

						<fieldset>
							<legend>{t("Daily minimum")}</legend>
							<div class="hm-row">
								<input
									name="dailyMinHours"
									type="number"
									inputmode="numeric"
									min="0"
									max="23"
									defaultValue="7"
									aria-label={`${t("Daily minimum")} ${t("h")}`}
									mix={[
										on("focus", (event) => selectOnFocus(event.currentTarget)),
										on("mouseup", (event) =>
											reassertSelectOnMouseUp(event.currentTarget, event),
										),
									]}
								/>
								<span class="unit" aria-hidden="true">
									{t("h")}
								</span>
								<input
									name="dailyMinMinutes"
									type="number"
									inputmode="numeric"
									min="0"
									max="59"
									defaultValue="0"
									aria-label={`${t("Daily minimum")} ${t("m")}`}
									mix={[
										on("focus", (event) => selectOnFocus(event.currentTarget)),
										on("mouseup", (event) =>
											reassertSelectOnMouseUp(event.currentTarget, event),
										),
									]}
								/>
								<span class="unit" aria-hidden="true">
									{t("m")}
								</span>
							</div>
							<p class="field-hint">
								{t("Used to calculate your quitting time and depot credit.")}
							</p>
						</fieldset>

						<fieldset>
							<legend>{t("Daily max")}</legend>
							<div class="hm-row">
								<input
									name="dailyMaxHours"
									type="number"
									inputmode="numeric"
									min="0"
									max="23"
									defaultValue="9"
									aria-label={`${t("Daily max")} ${t("h")}`}
									mix={[
										on("focus", (event) => selectOnFocus(event.currentTarget)),
										on("mouseup", (event) =>
											reassertSelectOnMouseUp(event.currentTarget, event),
										),
									]}
								/>
								<span class="unit" aria-hidden="true">
									{t("h")}
								</span>
								<input
									name="dailyMaxMinutes"
									type="number"
									inputmode="numeric"
									min="0"
									max="59"
									defaultValue="55"
									aria-label={`${t("Daily max")} ${t("m")}`}
									mix={[
										on("focus", (event) => selectOnFocus(event.currentTarget)),
										on("mouseup", (event) =>
											reassertSelectOnMouseUp(event.currentTarget, event),
										),
									]}
								/>
								<span class="unit" aria-hidden="true">
									{t("m")}
								</span>
							</div>
							<p class="field-hint">
								{t(
									"The most that can be booked in one day — extra time still credits the depot.",
								)}
							</p>
						</fieldset>

						<div class="form-field">
							<label class="form-field">
								{t("Date format")}
								<select name="dateFormat" defaultValue="de">
									<option value="de">{t("German (17.07.2026, 24h)")}</option>
									<option value="iso">{t("ISO 8601 (2026-07-17, 24h)")}</option>
									<option value="auto">{t("Browser default")}</option>
								</select>
							</label>
							<p class="field-hint">
								{t("How dates and times are displayed throughout the app.")}
							</p>
						</div>

						<button
							type="submit"
							name="_action"
							value="setup"
							class="btn btn-primary"
						>
							{t("Save and start tracking")}
						</button>
					</form>
				)
			}

			if (view.kind === "home") {
				const { data } = view
				return (
					<div class="form-card">
						<h1>ClockOut</h1>
						<a href={`/d/${data.id}`} class="btn btn-primary">
							{t("Go to your time tracking")}
						</a>
						<button
							type="button"
							class="btn"
							mix={on("click", () => {
								view = { kind: "settings", data }
								handle.update()
							})}
						>
							{t("Settings")}
						</button>
					</div>
				)
			}

			if (view.kind === "settings") {
				const { data } = view
				const dailyMinHours = Math.floor(data.settings.dailyMinimum / 60)
				const dailyMinMinutes = data.settings.dailyMinimum % 60
				const dailyMaxHours = Math.floor(data.settings.dailyMax / 60)
				const dailyMaxMinutes = data.settings.dailyMax % 60

				return (
					<form
						class="form-card"
						mix={on("submit", (event) => {
							event.preventDefault()
							void handleSettingsSubmit(data, new FormData(event.currentTarget))
						})}
					>
						<h1>{t("Settings")}</h1>

						<fieldset>
							<legend>{t("Daily minimum")}</legend>
							<div class="hm-row">
								<input
									name="dailyMinHours"
									type="number"
									inputmode="numeric"
									min="0"
									max="23"
									defaultValue={String(dailyMinHours)}
									aria-label={`${t("Daily minimum")} ${t("h")}`}
									mix={[
										on("focus", (event) => selectOnFocus(event.currentTarget)),
										on("mouseup", (event) =>
											reassertSelectOnMouseUp(event.currentTarget, event),
										),
									]}
								/>
								<span class="unit" aria-hidden="true">
									{t("h")}
								</span>
								<input
									name="dailyMinMinutes"
									type="number"
									inputmode="numeric"
									min="0"
									max="59"
									defaultValue={String(dailyMinMinutes)}
									aria-label={`${t("Daily minimum")} ${t("m")}`}
									mix={[
										on("focus", (event) => selectOnFocus(event.currentTarget)),
										on("mouseup", (event) =>
											reassertSelectOnMouseUp(event.currentTarget, event),
										),
									]}
								/>
								<span class="unit" aria-hidden="true">
									{t("m")}
								</span>
							</div>
							<p class="field-hint">
								{t("Used to calculate your quitting time and depot credit.")}
							</p>
						</fieldset>

						<fieldset>
							<legend>{t("Daily max")}</legend>
							<div class="hm-row">
								<input
									name="dailyMaxHours"
									type="number"
									inputmode="numeric"
									min="0"
									max="23"
									defaultValue={String(dailyMaxHours)}
									aria-label={`${t("Daily max")} ${t("h")}`}
									mix={[
										on("focus", (event) => selectOnFocus(event.currentTarget)),
										on("mouseup", (event) =>
											reassertSelectOnMouseUp(event.currentTarget, event),
										),
									]}
								/>
								<span class="unit" aria-hidden="true">
									{t("h")}
								</span>
								<input
									name="dailyMaxMinutes"
									type="number"
									inputmode="numeric"
									min="0"
									max="59"
									defaultValue={String(dailyMaxMinutes)}
									aria-label={`${t("Daily max")} ${t("m")}`}
									mix={[
										on("focus", (event) => selectOnFocus(event.currentTarget)),
										on("mouseup", (event) =>
											reassertSelectOnMouseUp(event.currentTarget, event),
										),
									]}
								/>
								<span class="unit" aria-hidden="true">
									{t("m")}
								</span>
							</div>
							<p class="field-hint">
								{t(
									"The most that can be booked in one day — extra time still credits the depot.",
								)}
							</p>
						</fieldset>

						<div class="form-field">
							<label class="form-field">
								{t("Date format")}
								<select
									name="dateFormat"
									defaultValue={data.settings.dateFormat ?? "de"}
								>
									<option value="de">{t("German (17.07.2026, 24h)")}</option>
									<option value="iso">{t("ISO 8601 (2026-07-17, 24h)")}</option>
									<option value="auto">{t("Browser default")}</option>
								</select>
							</label>
							<p class="field-hint">
								{t("How dates and times are displayed throughout the app.")}
							</p>
						</div>

						<button
							type="submit"
							name="_action"
							value="saveSettings"
							class="btn btn-primary"
						>
							{t("Save")}
						</button>
						<button
							type="button"
							class="btn"
							mix={on("click", () => {
								view = { kind: "home", data }
								handle.update()
							})}
						>
							{t("Cancel")}
						</button>
					</form>
				)
			}

			if (view.kind === "tracking") {
				const { data } = view
				return (
					<TrackingScreen
						data={data}
						now={new Date()}
						onStart={() => void handleStart(data)}
						onStop={() => void handleStop(data)}
						onBlockFormSubmit={(edits) =>
							void handleBlockFormSubmit(data, edits)
						}
						onBookDay={(bookingSec) => void handleBookDay(data, bookingSec)}
						t={t}
						actionStatus={actionStatus}
						banner={
							legacyDataReset && (
								<p class="time-banner" role="status">
									{t(
										"This update couldn't carry over your history — starting fresh from today.",
									)}
								</p>
							)
						}
					/>
				)
			}

			const { data, example, offsetMs } = view
			const now = new Date(Date.now() + offsetMs)
			const dateTime = `${formatWeekdayName(now, data.settings.dateFormat, "long")}, ${formatClockTime(now, data.settings.dateFormat)}`

			return (
				<TrackingScreen
					data={data}
					now={now}
					onStart={() => handleExampleStart(data, now)}
					onStop={() => handleExampleStop(data, now)}
					onBlockFormSubmit={(edits) =>
						handleExampleBlockFormSubmit(data, edits)
					}
					onBookDay={(bookingSec) =>
						handleExampleBookDay(data, bookingSec, now)
					}
					t={t}
					banner={
						<p class="time-banner" role="status">
							{t(
								'Demo: simulating "{name}" — {dateTime}. Nothing here is saved.',
								{ name: t(example.title), dateTime },
							)}{" "}
							<a href="/about">{t("Back to examples")}</a>
						</p>
					}
					skipStartLanding={example.skipStartLanding}
				/>
			)
		}
	},
)

type TrackingScreenProps = {
	data: TrackingData
	now: Date
	onStart: () => void
	onStop: () => void
	onBlockFormSubmit: (
		edits: Array<{ start: number | null; end: number | null }>,
	) => void
	onBookDay: (bookingSec: number) => void
	t: Translator
	banner?: RemixNode
	/** Omitted for example views, which never sync — every button's status
	 * simply stays "idle". */
	actionStatus?: (action: ActionName) => ActionStatus
	/** Set from `Example.skipStartLanding` (examples.ts) — an example whose
	 * point is a stat, not the landing itself (e.g. `depot-credit`), skips
	 * the "haven't started yet" greeting so it shows that stat immediately. */
	skipStartLanding?: boolean
}

function TrackingScreen(handle: Handle<TrackingScreenProps>) {
	// Once dismissed (via the landing screen's Back/Start work button), stays
	// dismissed for the rest of this component's lifetime — otherwise a quick
	// Stop right after Start (discarded as too short, requirement #10) would
	// re-show the landing screen the instant workedSec drops back to 0.
	let dismissed = false

	// Debounced autosave for the block-edit time inputs: typing resets this
	// timer, so a save only actually fires once the user pauses. The manual
	// Save button below stays live the whole time — this is a JS enhancement
	// layered on top of it, not a replacement (see progressive-enhancement
	// paradigm doc). `autosavePending` renders as a small dot on the Save
	// button while the timer is armed but hasn't fired yet.
	let autosaveTimer: ReturnType<typeof setTimeout> | null = null
	let autosavePending = false
	handle.signal.addEventListener("abort", () => {
		if (autosaveTimer !== null) clearTimeout(autosaveTimer)
	})

	return () => {
		const {
			data,
			now,
			onStart,
			onStop,
			onBlockFormSubmit,
			onBookDay,
			t,
			banner,
			actionStatus = () => "idle",
			skipStartLanding,
		} = handle.props
		const nowSec = Math.floor(now.getTime() / 1000)
		const summary = summarize(data, now)
		const dateFormat = data.settings.dateFormat

		// Shared by the block-form's submit handler and the debounced autosave
		// timer below, so both paths parse/commit edits identically.
		function submitBlockEdits(form: HTMLFormElement) {
			if (autosaveTimer !== null) {
				clearTimeout(autosaveTimer)
				autosaveTimer = null
			}
			autosavePending = false
			const formData = new FormData(form)
			const edits = data.blocks.map((_, i) => ({
				start: parseTimeInput(
					formTimeValue(formData, `block-${i}-start`),
					nowSec,
				),
				end: parseTimeInput(formTimeValue(formData, `block-${i}-end`), nowSec),
			}))
			onBlockFormSubmit(edits)
		}

		function scheduleAutosave(form: HTMLFormElement | null) {
			if (!form) return
			autosavePending = true
			if (autosaveTimer !== null) clearTimeout(autosaveTimer)
			autosaveTimer = setTimeout(() => {
				autosaveTimer = null
				submitBlockEdits(form)
			}, 1200)
			handle.update()
		}

		// A landing screen replaces the normal tracking view whenever there's
		// nothing to actually show yet: either the day's already booked out
		// (isDoneForToday), or tracking hasn't started at all today.
		const notStartedYet =
			!skipStartLanding &&
			!summary.isDoneForToday &&
			!summary.isRunning &&
			summary.workedSec === 0
		if (!dismissed && (summary.isDoneForToday || notStartedYet)) {
			const isMorning = now.getHours() < 12
			const greeting = summary.isDoneForToday
				? t("Done for today — see you tomorrow!")
				: isMorning
					? t("Good morning")
					: t("Welcome back")

			return (
				<div class="time-page time-landing">
					{banner}
					<div class="time-landing__visual">
						{summary.isDoneForToday ? (
							<svg viewBox="0 0 64 64" aria-hidden="true">
								<circle cx="32" cy="32" r="20" fill="currentColor" />
								<circle
									cx="42"
									cy="24"
									r="17"
									class="time-landing__visual-cutout"
								/>
								<path
									d="M12 16l1.6 3.6L17 21l-3.4 1.4L12 26l-1.6-3.6L7 21l3.4-1.4L12 16Z"
									fill="currentColor"
								/>
								<circle cx="50" cy="46" r="1.6" fill="currentColor" />
							</svg>
						) : isMorning ? (
							<svg
								viewBox="0 0 64 64"
								fill="none"
								aria-hidden="true"
								class="time-landing__visual--sun"
							>
								<path d="M18 46A14 14 0 0 1 46 46Z" fill="currentColor" />
								<path
									d="M10 46h44"
									stroke="currentColor"
									stroke-width="2"
									stroke-linecap="round"
								/>
								<line
									x1="32"
									y1="12"
									x2="32"
									y2="20"
									stroke="currentColor"
									stroke-width="2"
									stroke-linecap="round"
								/>
								<line
									x1="10"
									y1="26"
									x2="16"
									y2="31"
									stroke="currentColor"
									stroke-width="2"
									stroke-linecap="round"
								/>
								<line
									x1="54"
									y1="26"
									x2="48"
									y2="31"
									stroke="currentColor"
									stroke-width="2"
									stroke-linecap="round"
								/>
							</svg>
						) : (
							<svg viewBox="0 0 64 64" fill="none" aria-hidden="true">
								<rect
									x="14"
									y="28"
									width="30"
									height="24"
									rx="6"
									stroke="currentColor"
									stroke-width="2"
								/>
								<path
									d="M44 32h4a6 6 0 0 1 0 12h-4"
									stroke="currentColor"
									stroke-width="2"
									stroke-linecap="round"
								/>
								<path
									d="M22 22c0-3 3-3 3-6s-3-3-3-6"
									stroke="currentColor"
									stroke-width="2"
									stroke-linecap="round"
								/>
								<path
									d="M32 22c0-3 3-3 3-6s-3-3-3-6"
									stroke="currentColor"
									stroke-width="2"
									stroke-linecap="round"
								/>
							</svg>
						)}
					</div>
					<p
						class="time-stat time-stat--primary time-landing__headline"
						data-done={summary.isDoneForToday}
					>
						{greeting}
					</p>
					<button
						type="button"
						class={
							summary.isDoneForToday
								? "btn btn-primary time-landing__action"
								: "toggle-button time-landing__action"
						}
						aria-live="polite"
						mix={on("click", () => {
							if (!summary.isDoneForToday) onStart()
							dismissed = true
							handle.update()
						})}
					>
						{ActionButtonBody({
							// Whichever action actually produced this landing state: a
							// completed Book (isDoneForToday) or a Stop that discarded
							// a too-short session back to "nothing worked yet" — either
							// way, this button is the only one on screen right now, so
							// that action's status has to surface here or nowhere.
							status: actionStatus(summary.isDoneForToday ? "book" : "toggle"),
							label: summary.isDoneForToday ? t("Back") : t("Start work"),
							t,
						})}
					</button>
				</div>
			)
		}

		const defaultBookingMinutes = Math.round(summary.defaultBookingSec / 60)
		const defaultBookingHours = Math.floor(defaultBookingMinutes / 60)
		const defaultBookingRemainderMinutes = defaultBookingMinutes % 60
		// Same ceiling bookDay() itself clamps to (time-tracking.ts): a short
		// day can only be topped up as far as the depot actually covers, not
		// unconditionally up to the daily max.
		const maxBookingSec = Math.min(
			data.settings.dailyMax * 60,
			summary.workedSec + Math.max(0, summary.depotSec),
		)

		const isPastQuittingTime = summary.quittingTimeSec <= nowSec
		const quittingTime = formatClockTime(
			new Date(summary.quittingTimeSec * 1000),
			dateFormat,
		)

		return (
			<div class="time-page">
				{banner}
				<div class="time-stats">
					<p
						class="time-stat time-stat--primary"
						data-past={!summary.isDoneForToday && isPastQuittingTime}
						data-done={summary.isDoneForToday}
					>
						{summary.isDoneForToday
							? t("Done for today — see you tomorrow!")
							: isPastQuittingTime
								? t("Quitting time was: {time}", { time: quittingTime })
								: t("Quitting time: {time}", { time: quittingTime })}
					</p>
					<p class="time-stat time-stat--secondary">
						{t("Depot: {duration}", {
							duration: formatDuration(summary.depotSec),
						})}
					</p>
				</div>
				<form
					class="block-form"
					mix={on("submit", (event) => {
						event.preventDefault()
						submitBlockEdits(event.currentTarget)
					})}
				>
					<ul class="block-list">
						{data.blocks.map((block: Block, i: number) => (
							<li key={i} class="data-row block-row">
								<div class="hm-row">
									<input
										key={`start-${i}-${block.start ?? "empty"}`}
										type="time"
										name={`block-${i}-start`}
										aria-label={t("Start")}
										defaultValue={timeInputValue(block.start)}
										mix={on("input", (event) =>
											scheduleAutosave(event.currentTarget.form),
										)}
									/>
									<span aria-hidden="true">–</span>
									<input
										key={`end-${i}-${block.end ?? "empty"}`}
										type="time"
										name={`block-${i}-end`}
										aria-label={t("End")}
										defaultValue={timeInputValue(block.end)}
										mix={on("input", (event) =>
											scheduleAutosave(event.currentTarget.form),
										)}
									/>
								</div>
								{/* Only offered once there's actually something to clear — the
								guaranteed-empty trailing block (see ensureTrailingBlock in
								time-tracking.ts) has nothing to do, so it never gets one. */}
								{(block.start !== null || block.end !== null) && (
									<button
										type="submit"
										name="_action"
										value={`clearBlock-${i}`}
										class="block-row__clear"
										aria-label={t("Clear this entry")}
										mix={on("click", (event) => {
											event.preventDefault()
											const form = event.currentTarget.form
											if (!form) return
											const startInput = form.elements.namedItem(
												`block-${i}-start`,
											) as HTMLInputElement
											const endInput = form.elements.namedItem(
												`block-${i}-end`,
											) as HTMLInputElement
											startInput.value = ""
											endInput.value = ""
											submitBlockEdits(form)
										})}
									>
										×
									</button>
								)}
							</li>
						))}
					</ul>
					<button
						type="submit"
						name="_action"
						value="saveBlocks"
						class="btn btn-primary"
						aria-live="polite"
					>
						{ActionButtonBody({
							status: autosavePending ? "pending" : actionStatus("saveBlocks"),
							label: t("Save"),
							t,
						})}
					</button>
				</form>
				<form
					mix={on("submit", (event) => {
						event.preventDefault()
						if (summary.isRunning) onStop()
						else onStart()
					})}
				>
					<button
						type="submit"
						name="_action"
						value={summary.isRunning ? "stop" : "start"}
						className="toggle-button"
						data-running={summary.isRunning}
						aria-live="polite"
					>
						{ActionButtonBody({
							status: actionStatus("toggle"),
							label: summary.isRunning ? t("Stop") : t("Start"),
							t,
						})}
					</button>
				</form>
				<form
					class="booking-form"
					mix={on("submit", (event) => {
						event.preventDefault()
						const formData = new FormData(event.currentTarget)
						onBookDay(
							readMinutes(formData, "bookingHours", "bookingMinutes") * 60,
						)
					})}
				>
					<fieldset>
						<legend>{t("Booking time")}</legend>
						<div class="hm-row">
							<input
								name="bookingHours"
								type="number"
								inputmode="numeric"
								min="0"
								max="23"
								defaultValue={String(defaultBookingHours)}
								aria-label={`${t("Booking time")} ${t("h")}`}
								mix={[
									on("focus", (event) => selectOnFocus(event.currentTarget)),
									on("mouseup", (event) =>
										reassertSelectOnMouseUp(event.currentTarget, event),
									),
									on("input", (event) => {
										syncBookingTimeValidity(
											event.currentTarget.form,
											maxBookingSec,
											t,
										)
										syncBookingDepotPreview(
											event.currentTarget.form,
											data,
											nowSec,
											t,
										)
									}),
								]}
							/>
							<span class="unit" aria-hidden="true">
								{t("h")}
							</span>
							<input
								name="bookingMinutes"
								type="number"
								inputmode="numeric"
								min="0"
								max="59"
								defaultValue={String(defaultBookingRemainderMinutes)}
								aria-label={`${t("Booking time")} ${t("m")}`}
								mix={[
									on("focus", (event) => selectOnFocus(event.currentTarget)),
									on("mouseup", (event) =>
										reassertSelectOnMouseUp(event.currentTarget, event),
									),
									on("input", (event) => {
										syncBookingTimeValidity(
											event.currentTarget.form,
											maxBookingSec,
											t,
										)
										syncBookingDepotPreview(
											event.currentTarget.form,
											data,
											nowSec,
											t,
										)
									}),
								]}
							/>
							<span class="unit" aria-hidden="true">
								{t("m")}
							</span>
						</div>
					</fieldset>
					<button
						type="submit"
						name="_action"
						value="book"
						class="btn btn-primary"
						aria-live="polite"
					>
						{ActionButtonBody({
							status: actionStatus("book"),
							label: t("Book"),
							t,
						})}
					</button>
					<p class="field-hint" id="booking-depot-preview">
						{t("Depot after booking: {duration}", {
							duration: formatDuration(
								previewDepotAfterBooking(
									data,
									defaultBookingHours * 3600 +
										defaultBookingRemainderMinutes * 60,
									nowSec,
								),
							),
						})}
					</p>
				</form>
			</div>
		)
	}
}
