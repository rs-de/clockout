import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { generateId } from "../app/utils/id.ts"

describe("generateId", () => {
	it("produces 21 URL-safe characters, like the nanoid() it replaced", () => {
		for (let i = 0; i < 1000; i++) {
			assert.match(generateId(), /^[A-Za-z0-9_-]{21}$/)
		}
	})

	it("does not repeat", () => {
		const ids = new Set(Array.from({ length: 10_000 }, generateId))
		assert.equal(ids.size, 10_000)
	})
})
