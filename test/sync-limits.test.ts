import assert from "node:assert/strict"
import * as fs from "node:fs/promises"
import * as os from "node:os"
import * as path from "node:path"
import { after, before, describe, test } from "node:test"

import { isRateLimited } from "../app/utils/rate-limit.ts"

test("isRateLimited allows max calls per window and key, then blocks until it elapses", (t) => {
	t.mock.timers.enable({ apis: ["Date"], now: 0 })
	assert.equal(isRateLimited("a", 1000, 2), false)
	assert.equal(isRateLimited("a", 1000, 2), false)
	assert.equal(isRateLimited("a", 1000, 2), true)
	assert.equal(isRateLimited("b", 1000, 2), false, "other keys are separate")
	t.mock.timers.setTime(1000)
	assert.equal(isRateLimited("a", 1000, 2), false)
})

describe("PUT /sync/:id limits", () => {
	let dataDir: string
	let put: (id: string, ciphertext?: string) => Promise<number>

	before(async () => {
		dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "clockout-limits-"))
		// Read when the modules load, hence the dynamic import.
		process.env.CLOCKOUT_DATA_DIR = dataDir
		process.env.SYNC_NEW_PER_MINUTE = "3"
		process.env.SYNC_MAX_DOCUMENTS = "4"
		const { router } = await import("../app/router.ts")
		put = async (id, ciphertext = "Y3Q=") => {
			const body = JSON.stringify({
				id,
				salt: "c2FsdA==",
				iv: "aXY=",
				ciphertext,
			})
			const response = await router.fetch(
				new Request(`http://localhost/sync/${id}`, {
					method: "PUT",
					headers: {
						"Content-Type": "application/json",
						"Content-Length": String(body.length),
					},
					body,
				}),
			)
			return response.status
		}
	})

	after(async () => {
		await fs.rm(dataDir, { recursive: true, force: true })
	})

	test("limits new documents, never updates of existing ones", async (t) => {
		t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 })
		assert.equal(await put("one"), 204)
		assert.equal(await put("two"), 204)
		assert.equal(await put("three"), 204)
		assert.equal(await put("four"), 429)
		assert.equal(await put("one", "dXBkYXRl"), 204)

		t.mock.timers.setTime(1_060_000)
		assert.equal(await put("four"), 204)
		assert.equal(await put("five"), 507, "full: no further new documents")
		assert.equal(await put("two", "dXBkYXRl"), 204, "saving still works")
	})

	test("rejects a document larger than decades of bookings", async () => {
		assert.equal(await put("one", "a".repeat(500_001)), 400)
		assert.equal(await put("one", "a".repeat(600_000)), 413)
	})
})
