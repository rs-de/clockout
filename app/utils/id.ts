// URL-safe alphabet of exactly 64 symbols: `byte & 63` maps every random
// byte onto it uniformly (256 is a multiple of 64), so there is no modulo
// bias. Same id shape as the nanoid() this replaced (21 characters, ~126
// bits), so existing document ids and /d/:id URLs stay valid.
const ALPHABET =
	"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-"

const ID_LENGTH = 21

export const generateId = (): string =>
	Array.from(
		crypto.getRandomValues(new Uint8Array(ID_LENGTH)),
		(byte) => ALPHABET[byte & 63],
	).join("")
