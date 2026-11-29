import assert from "node:assert/strict"
import * as fs from "node:fs/promises"
import * as os from "node:os"
import * as path from "node:path"
import { afterEach, beforeEach, describe, test } from "node:test"

import { createSyncStore } from "../app/data/sync-store.server.ts"

const DOC = { id: "abc123", salt: "c2FsdA==", iv: "aXY=", ciphertext: "Y3Q=" }

describe("sync-store", () => {
	let dataDir: string

	beforeEach(async () => {
		dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "clockout-sync-"))
	})

	afterEach(async () => {
		await fs.rm(dataDir, { recursive: true, force: true })
	})

	test("returns undefined for a document that was never written", async () => {
		const store = createSyncStore(dataDir)
		assert.equal(await store.read("missing"), undefined)
	})

	test("round-trips a written document", async () => {
		const store = createSyncStore(dataDir)
		await store.write(DOC)
		assert.deepEqual(await store.read(DOC.id), DOC)
	})

	test("overwrites a document written under the same id", async () => {
		const store = createSyncStore(dataDir)
		await store.write(DOC)
		const updated = { ...DOC, ciphertext: "dXBkYXRlZA==" }
		await store.write(updated)
		assert.deepEqual(await store.read(DOC.id), updated)
	})

	test("creates the data directory on first write", async () => {
		const nested = path.join(dataDir, "nested", "dir")
		const store = createSyncStore(nested)
		await store.write(DOC)
		assert.deepEqual(await store.read(DOC.id), DOC)
	})

	test("removes documents untouched since the cutoff, and only those", async () => {
		const store = createSyncStore(dataDir)
		const old = new Date("2025-01-01")
		const cutoff = new Date("2026-01-01")
		await store.write({ ...DOC, id: "stale" })
		await store.write({ ...DOC, id: "fresh" })
		await store.write({ ...DOC, id: "unlocked" })
		await fs.writeFile(path.join(dataDir, "not-a-document.txt"), "")
		for (const name of ["stale.json", "unlocked.json", "not-a-document.txt"]) {
			await fs.utimes(path.join(dataDir, name), old, old)
		}
		// Reading counts as use.
		await store.read("unlocked")

		assert.equal(await store.removeStale(cutoff), 1)
		assert.equal(await store.read("stale"), undefined)
		assert.notEqual(await store.read("fresh"), undefined)
		assert.notEqual(await store.read("unlocked"), undefined)
		await fs.access(path.join(dataDir, "not-a-document.txt"))
	})

	test("has nothing to remove before the first write", async () => {
		const store = createSyncStore(path.join(dataDir, "missing"))
		assert.equal(await store.removeStale(new Date()), 0)
	})

	test("rejects an id that isn't a safe filename (path traversal guard)", async () => {
		const store = createSyncStore(dataDir)
		await assert.rejects(() => store.write({ ...DOC, id: "../../etc/passwd" }))
		await assert.rejects(() => store.read("../../etc/passwd"))
	})
})
