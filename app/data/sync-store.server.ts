import { randomUUID } from "node:crypto"
import * as fs from "node:fs/promises"
import * as path from "node:path"

import type { SerializedEncryptedDocument } from "../utils/tracking-document.ts"

/**
 * Stores opaque encrypted blobs on disk, one file per document id. Never
 * touches crypto or plaintext — the server can't decrypt these, only the
 * password (which it never sees) can.
 */
export function createSyncStore(dataDir: string) {
	function fileFor(id: string): string {
		if (!/^[A-Za-z0-9_-]+$/.test(id))
			throw new Error(`Invalid document id: ${id}`)
		return path.join(dataDir, `${id}.json`)
	}

	return {
		async read(id: string): Promise<SerializedEncryptedDocument | undefined> {
			const file = fileFor(id)
			try {
				const raw = await fs.readFile(file, "utf8")
				// Unlocking counts as use too (see removeStale); writing updates
				// the modification time by itself.
				const now = new Date()
				await fs.utimes(file, now, now).catch(() => {})
				return JSON.parse(raw) as SerializedEncryptedDocument
			} catch (error) {
				if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined
				throw error
			}
		},

		async exists(id: string): Promise<boolean> {
			return fs.access(fileFor(id)).then(
				() => true,
				() => false,
			)
		},

		async count(): Promise<number> {
			const names = await fs.readdir(dataDir).catch(() => [])
			return names.filter((name) => name.endsWith(".json")).length
		},

		async write(doc: SerializedEncryptedDocument): Promise<void> {
			await fs.mkdir(dataDir, { recursive: true })
			const file = fileFor(doc.id)
			// Written next to the target and renamed over it, so a crash leaves
			// either the old document or the new one, never half of one.
			const temp = `${file}.${randomUUID()}.tmp`
			try {
				await fs.writeFile(temp, JSON.stringify(doc), { flush: true })
				await fs.rename(temp, file)
			} catch (error) {
				await fs.rm(temp, { force: true }).catch(() => {})
				throw error
			}
		},

		/**
		 * Deletes documents neither written nor read since `cutoff` and returns
		 * how many. There are no accounts to prune against, so inactivity is the
		 * only sign that a document was abandoned.
		 */
		async removeStale(cutoff: Date): Promise<number> {
			let names: string[]
			try {
				names = await fs.readdir(dataDir)
			} catch (error) {
				if ((error as NodeJS.ErrnoException).code === "ENOENT") return 0
				throw error
			}
			let removed = 0
			for (const name of names) {
				// Only this store's own files (a crash may leave a .tmp behind),
				// never anything else on the volume.
				if (!/^[A-Za-z0-9_-]+\.json(\.[0-9a-f-]+\.tmp)?$/.test(name)) continue
				const file = path.join(dataDir, name)
				try {
					const { mtime } = await fs.stat(file)
					if (mtime >= cutoff) continue
					await fs.unlink(file)
					removed++
				} catch (error) {
					if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error
				}
			}
			return removed
		},
	}
}

export const syncStore = createSyncStore(
	process.env.CLOCKOUT_DATA_DIR ?? path.join(process.cwd(), "data", "sync"),
)
