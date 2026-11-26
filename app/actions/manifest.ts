import type { Translator } from "../utils/i18n.ts"

/**
 * The web app manifest, shared by the generic /manifest.webmanifest and the
 * per-document /d/:id/manifest — they differ only in start_url, so an
 * installed icon opens straight back into its own document.
 */
export function manifestResponse(t: Translator, startUrl: string): Response {
	return new Response(
		JSON.stringify({
			name: "ClockOut",
			short_name: "ClockOut",
			description: t(
				"Lean, private time tracking that shows when you're done for the day and how much overtime is banked.",
			),
			start_url: startUrl,
			display: "standalone",
			background_color: "#eaf4ff",
			theme_color: "hsl(206, 100%, 50%)",
			icons: [
				{
					src: "/icons/manifest-icon-192.maskable.png",
					sizes: "192x192",
					type: "image/png",
					purpose: "any maskable",
				},
				{
					src: "/icons/manifest-icon-512.maskable.png",
					sizes: "512x512",
					type: "image/png",
					purpose: "any maskable",
				},
			],
		}),
		{ headers: { "content-type": "application/manifest+json" } },
	)
}
