import { defineConfig } from "@playwright/test"

// Lets context.route() see requests made by the service worker, so tests can
// stall the network behind the SW's cache (Chromium only).
process.env.PW_EXPERIMENTAL_SERVICE_WORKER_NETWORK_EVENTS = "1"

// Own port and sync-data dir, never shared with `pnpm dev` (44200): a reused
// or foreign server on the same port would make the suite test the wrong app.
const PORT = 44201
const URL = `http://localhost:${PORT}`

export default defineConfig({
	testDir: "./tests",
	use: {
		baseURL: URL,
	},
	webServer: {
		command: "node --import remix/node-tsx server.ts",
		url: URL,
		env: {
			PORT: String(PORT),
			CLOCKOUT_DATA_DIR: "./tmp/e2e-sync",
			// Nearly every test sets up its own document.
			SYNC_NEW_PER_MINUTE: "1000",
			SYNC_MAX_DOCUMENTS: "100000",
		},
		reuseExistingServer: false,
		timeout: 30_000,
	},
})
