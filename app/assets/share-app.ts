/**
 * Sends the app's address from the "recommend this app" popover
 * (ui/share-app.tsx): the device's share sheet, else the clipboard. Delegated
 * from the document, so it also works after soft navigations.
 */
export function initShareApp(): void {
	document.addEventListener("click", (event) => {
		const button = (event.target as Element | null)?.closest<HTMLElement>(
			"[data-share-app]",
		)
		if (button) void share(button)
	})
}

async function share(button: HTMLElement): Promise<void> {
	const { shareApp: url = "", shareTitle: title, shareCopied } = button.dataset
	if (navigator.share) {
		// Rejects when the user cancels: nothing to report then.
		await navigator.share({ url, title }).catch(() => {})
		return
	}
	const copied = await navigator.clipboard?.writeText(url).then(
		() => true,
		() => false,
	)
	const status = button
		.closest(".app-popover")
		?.querySelector(".app-popover__status")
	if (copied && status) status.textContent = shareCopied ?? ""
}
