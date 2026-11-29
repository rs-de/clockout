import type { Lang } from "./i18n.ts"
import type { DateFormat } from "./time-tracking.ts"

function pad2(n: number): string {
	return String(n).padStart(2, "0")
}

/** A weekday name is text, so it follows the page's language, not the date format setting. */
export function formatWeekdayName(date: Date, lang: Lang): string {
	return date.toLocaleDateString(lang, { weekday: "long" })
}

/**
 * Day + month, no year — e.g. `17.07.` (de), `07-17` (iso), or the browser's
 * own order (auto). `dateFormat` is optional so a document persisted before
 * this setting existed keeps the "auto" behavior it always had.
 */
export function formatDayMonth(
	date: Date,
	dateFormat: DateFormat | undefined,
): string {
	const day = pad2(date.getDate())
	const month = pad2(date.getMonth() + 1)
	if (dateFormat === "de") return `${day}.${month}.`
	if (dateFormat === "iso") return `${month}-${day}`
	return date.toLocaleDateString(undefined, {
		day: "2-digit",
		month: "2-digit",
	})
}

/** 24h `HH:mm` for de/iso, the browser's own clock convention for auto. */
export function formatClockTime(
	date: Date,
	dateFormat: DateFormat | undefined,
): string {
	if (dateFormat === "de" || dateFormat === "iso") {
		return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`
	}
	return date.toLocaleTimeString(undefined, {
		hour: "2-digit",
		minute: "2-digit",
	})
}

export type Season = "spring" | "summer" | "autumn" | "winter" | "christmas"

/** Meteorological (not astronomical) seasons, Northern-hemisphere-fixed —
 * this app has no location data to derive a hemisphere from, and its only
 * user base so far is Northern-hemisphere. December is carved out of winter
 * as its own "christmas" season rather than folded in with Jan/Feb. */
export function getSeason(date: Date): Season {
	const month = date.getMonth()
	if (month === 11) return "christmas"
	if (month <= 1) return "winter"
	if (month <= 4) return "spring"
	if (month <= 7) return "summer"
	return "autumn"
}
