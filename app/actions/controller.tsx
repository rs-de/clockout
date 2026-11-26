import { createController } from "remix/router"

import { appVersion, fetchAsset } from "../assets.ts"
import { routes } from "../routes.ts"
import { AboutPage } from "../ui/about.tsx"
import { App } from "../ui/app.tsx"
import { Document } from "../ui/document.tsx"
import { manifestResponse } from "./manifest.ts"

export default createController(routes, {
	actions: {
		async assets(context) {
			return (
				(await fetchAsset(context.request)) ??
				new Response("Not Found", { status: 404 })
			)
		},
		async sw(context) {
			const url = new URL(
				routes.assets.href({ path: "app/assets/sw.ts" }),
				context.url,
			)
			return (
				(await fetchAsset(new Request(url))) ??
				new Response("Not Found", { status: 404 })
			)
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
	},
})
