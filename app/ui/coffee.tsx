import type { Handle } from "remix/component"

import type { Translator } from "../utils/i18n.ts"

// The personal Wero code (no amount, so the payer picks one). Also encoded in
// public/icons/wero-qr.svg: regenerate that file when this changes.
const WERO_URL = "https://share.wero-wallet.eu/p/1/c/danxyz7DgY"
const POPOVER_ID = "coffee"

/** The header's coffee button and its popover (native, works without JS). */
export function Coffee(handle: Handle<{ t: Translator }>) {
	return () => {
		const { t } = handle.props
		return (
			<>
				<button
					type="button"
					class="btn-coffee"
					popovertarget={POPOVER_ID}
					aria-label={t("Buy a coffee")}
				>
					<svg
						class="btn-coffee__cup"
						viewBox="0 0 32 32"
						width="32"
						height="32"
						fill="none"
						aria-hidden="true"
					>
						<path
							d="M12.5 7c-1.8-2 1.8-3.5 0-6M19.5 7c-1.8-2 1.8-3.5 0-6"
							stroke="#fff"
							stroke-opacity=".8"
							stroke-width="2"
							stroke-linecap="round"
						/>
						<ellipse cx="16" cy="28.5" rx="15" ry="3.5" fill="#c9dcf0" />
						<path
							d="M24 14.5h1a4 4 0 0 1 0 8h-2"
							stroke="#fff"
							stroke-width="3"
							stroke-linecap="round"
						/>
						<path
							d="M6 12.5c0-1.2 1-2 2-2h16c1 0 2 .8 2 2v5.5c0 6-4 10.5-10 10.5S6 24 6 18z"
							fill="#fff"
						/>
						<ellipse cx="16" cy="13" rx="8" ry="2" fill="#6f4e37" />
					</svg>
					<span class="btn-coffee__label btn-coffee__label--short">
						{t("Coffee")}
					</span>
					<span class="btn-coffee__label btn-coffee__label--long">
						{t("Buy a coffee")}
					</span>
				</button>
				<div
					id={POPOVER_ID}
					class="app-popover"
					popover="auto"
					role="dialog"
					aria-labelledby="coffee-title"
				>
					<h2 id="coffee-title">{t("Buy a coffee")}</h2>
					<p>
						{t(
							"If you like the app, you can send me any amount with Wero, via your banking app. It's voluntary, and the app stays free.",
						)}
					</p>
					<p>
						{t("Recipient:")} <b>Jochen Probst</b>
					</p>
					<p>
						<a
							class="app-popover__action"
							href={WERO_URL}
							target="_blank"
							rel="noreferrer"
						>
							{t("Pay with Wero")}
						</a>
					</p>
					<figure class="app-popover__qr">
						<img
							src="/icons/wero-qr.svg"
							alt={t("QR code to pay with Wero")}
							width={160}
							height={160}
							loading="lazy"
						/>
						<figcaption>{t("Or scan it with your phone")}</figcaption>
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
