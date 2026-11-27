import * as fs from "node:fs/promises"
import * as path from "node:path"
import * as url from "node:url"

import { marked } from "marked"
import { unsafeHTML } from "remix/component"
import { createController } from "remix/router"

import {
	appVersion,
	fetchAsset,
	precacheAssets,
	serviceWorkerHref,
} from "../assets.ts"
import { routes } from "../routes.ts"
import { AboutPage } from "../ui/about.tsx"
import { App } from "../ui/app.tsx"
import { Document } from "../ui/document.tsx"
import { manifestResponse } from "./manifest.ts"

const ROOT = path.resolve(
	path.dirname(url.fileURLToPath(import.meta.url)),
	"../..",
)

export default createController(routes, {
	actions: {
		async assets(context) {
			return (
				(await fetchAsset(context.request)) ??
				new Response("Not Found", { status: 404 })
			)
		},
		async sw(context) {
			const response = await fetchAsset(
				new Request(new URL(serviceWorkerHref, context.url)),
			)
			if (!response) return new Response("Not Found", { status: 404 })
			// Served under its stable /sw.js name, so the asset server's
			// `immutable` header for the fingerprinted URL must not carry over:
			// the browser's update check has to see each new release.
			const headers = new Headers(response.headers)
			headers.set("Cache-Control", "no-cache")
			return new Response(response.body, { status: response.status, headers })
		},
		precache() {
			return Response.json({ assets: precacheAssets })
		},
		version() {
			return Response.json({ version: appVersion })
		},
		manifest({ i18n: { t } }) {
			return manifestResponse(t, routes.home.href())
		},
		home({ render, i18n: { lang } }) {
			return render(
				<Document lang={lang}>
					<App lang={lang} />
				</Document>,
			)
		},
		example({ render, i18n: { lang } }) {
			return render(
				<Document lang={lang}>
					<App lang={lang} />
				</Document>,
			)
		},
		about({ render, i18n: { lang } }) {
			return render(
				<Document title="About — clockout" lang={lang}>
					<AboutPage lang={lang} />
				</Document>,
			)
		},
		// The repo's own CHANGELOG.md, rendered in the app's layout (and
		// precached, so it works offline) instead of linking out to GitHub.
		async changelog({ render, i18n: { lang } }) {
			const markdown = await fs.readFile(
				path.join(ROOT, "CHANGELOG.md"),
				"utf-8",
			)
			const html = await marked(markdown)
			return render(
				<Document title="Changelog — clockout" lang={lang}>
					<article class="changelog-page" innerHTML={unsafeHTML(html)} />
				</Document>,
			)
		},
	},
})
