import * as http from "node:http"
import { createRequestListener } from "remix/node-fetch-server"

import { router } from "./app/router.ts"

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
