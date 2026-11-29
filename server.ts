import * as http from "node:http"
import { createRequestListener } from "remix/node-fetch-server"

import { syncStore } from "./app/data/sync-store.server.ts"
import { router } from "./app/router.ts"

const DAY_MS = 24 * 60 * 60 * 1000
const STALE_AFTER_DAYS = 365
const CLEANUP_DELAY_MS = Number(process.env.CLEANUP_DELAY_MS ?? 2 * 60 * 1000)

async function removeStaleDocuments() {
	const removed = await syncStore.removeStale(
		new Date(Date.now() - STALE_AFTER_DAYS * DAY_MS),
	)
	if (removed > 0) console.log(`Cleanup: removed ${removed} stale document(s)`)
}

const port = process.env.PORT ? Number.parseInt(process.env.PORT, 10) : 44200

function withSecurityHeaders(response: Response): Response {
	const headers = new Headers(response.headers)
	// Content-Security-Policy (with its per-request nonce) is set by the
	// `csp()` router middleware, not here — it needs the same nonce value
	// used on the <ImportMap> script tag, which this outer wrapper has no
	// access to.
	headers.set("X-Frame-Options", "DENY")
	headers.set("X-Content-Type-Options", "nosniff")
	headers.set("Referrer-Policy", "strict-origin-when-cross-origin")
	return new Response(response.body, {
		status: response.status,
		statusText: response.statusText,
		headers,
	})
}

const server = http.createServer(
	createRequestListener(async (request) => {
		try {
			return withSecurityHeaders(await router.fetch(request))
		} catch (error) {
			if (!(request.signal.aborted && error === request.signal.reason)) {
				console.error(error)
			}
			return withSecurityHeaders(
				new Response("Internal Server Error", { status: 500 }),
			)
		}
	}),
)

// No auto-kill of whatever holds the port (it may be another app's server):
// fail loudly instead.
server.on("error", (error: NodeJS.ErrnoException) => {
	if (error.code !== "EADDRINUSE") throw error
	console.error(`Port ${port} is already in use; stop that server or set PORT.`)
	process.exit(1)
})

server.listen(port, () => {
	console.log(`Server listening on http://localhost:${port}`)
	// Soon after every start, since an idle machine is stopped before the daily
	// timer fires. Not at once: whoever woke the machine may be about to unlock
	// an old document, which counts as use. Kept short, or the machine would
	// often be stopped first.
	setTimeout(() => {
		removeStaleDocuments().catch(console.error)
		setInterval(() => removeStaleDocuments().catch(console.error), DAY_MS)
	}, CLEANUP_DELAY_MS)
})

let shuttingDown = false

function shutdown() {
	if (shuttingDown) {
		return
	}

	shuttingDown = true
	server.close(() => process.exit(0))
	server.closeAllConnections()
}

process.on("SIGINT", shutdown)
process.on("SIGTERM", shutdown)
