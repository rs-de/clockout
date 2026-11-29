type Bucket = { count: number; resetAt: number }

const buckets = new Map<string, Bucket>()

/** Fixed-window counter: allows up to `max` calls per `windowMs` for a given key. */
export function isRateLimited(
	key: string,
	windowMs: number,
	max: number,
): boolean {
	const now = Date.now()
	const bucket = buckets.get(key)
	if (!bucket || now >= bucket.resetAt) {
		buckets.set(key, { count: 1, resetAt: now + windowMs })
		return false
	}
	if (bucket.count >= max) return true
	bucket.count++
	return false
}
