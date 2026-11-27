import { defineConfig } from "@playwright/test"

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
		env: { PORT: String(PORT), CLOCKOUT_DATA_DIR: "./tmp/e2e-sync" },
		reuseExistingServer: false,
		timeout: 30_000,
	},
})
