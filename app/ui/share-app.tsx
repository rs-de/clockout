import type { Handle } from "remix/component"

import type { Translator } from "../utils/i18n.ts"

// Always the app's start page, never the current one: that URL can be the key
// to somebody's data. Also encoded in public/icons/app-qr.svg.
const APP_URL = "https://rs-de-clockout.fly.dev"
const POPOVER_ID = "share-app"

/** The footer's "recommend this app" button and its popover. */
export function ShareApp(handle: Handle<{ t: Translator }>) {
	return () => {
		const { t } = handle.props
		return (
			<>
				<button type="button" popovertarget={POPOVER_ID}>
					{t("Recommend this app")}
				</button>
				<div
					id={POPOVER_ID}
					class="app-popover"
					popover="auto"
					role="dialog"
					aria-labelledby="share-app-title"
				>
					<h2 id="share-app-title">{t("Recommend this app")}</h2>
					<p>
						<b>{t("You only share the app, not your times.")}</b>
					</p>
					<p class="app-popover__url">{APP_URL}</p>
					{/* Handled in assets/share-app.ts; without JS the address above
					    is there to copy. */}
					<p class="app-popover__script">
						<button
							type="button"
							class="app-popover__action"
							data-share-app={APP_URL}
							data-share-title="ClockOut"
							data-share-copied={t("Link copied!")}
						>
							{t("Send link")}
						</button>
					</p>
					<p class="app-popover__status" role="status" />
					<figure class="app-popover__qr">
						<img
							src="/icons/app-qr.svg"
							alt={t("QR code linking to this app")}
							width={160}
							height={160}
							loading="lazy"
						/>
						<figcaption>{t("Or have it scanned")}</figcaption>
					</figure>
					<button
						type="button"
						class="app-popover__close"
						popovertarget={POPOVER_ID}
						popovertargetaction="hide"
					>
						{t("Close")}
					</button>
				</div>
			</>
		)
	}
}
