import * as http from "node:http"
import { createRequestListener } from "remix/node-fetch-server"

import { router } from "./app/router.ts"

const port = process.env.PORT ? Number.parseInt(process.env.PORT, 10) : 44200

const server = http.createServer(
	createRequestListener(async (request) => {
		try {
			return await router.fetch(request)
		} catch (error) {
			if (!(request.signal.aborted && error === request.signal.reason)) {
				console.error(error)
			}
			return new Response("Internal Server Error", { status: 500 })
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
