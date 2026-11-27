import { execSync } from "node:child_process"

import { createAssetServer } from "remix/assets"
import pkg from "../package.json" with { type: "json" }

const rootDir = process.cwd()
// Only `pnpm dev` sets development; anything else (start, e2e, Lighthouse,
// Docker) runs the production pipeline — fingerprints, minification and the
// production service worker.
const isDevelopment = process.env.NODE_ENV === "development"

export const appVersion = pkg.version

// Git hash where available (dev); the Docker image has no .git/ (see
// .dockerignore), so fall back to the package version — deploys only run on
// `v<version>` tags, so it changes with every release. It must never be a
// constant across deploys: sw.ts's cache name and the /sw.js?v= registration
// URL are derived from it.
function getBuildStamp(): string {
	try {
		return execSync("git rev-parse --short HEAD", {
			encoding: "utf-8",
			stdio: ["ignore", "pipe", "ignore"],
		}).trim()
	} catch {
		return pkg.version
	}
}

// Versions the service worker's cache name (see app/assets/sw.ts) so every
// deploy gets a fresh cache without a human remembering to bump a constant.
export const buildStamp = getBuildStamp()

export const assetServer = createAssetServer({
	basePath: "/assets",
	rootDir,
	mounts: { app: "app", node_modules: "node_modules" },
	allowFiles: [
		"app/routes.ts",
		"app/assets/**",
		"app/i18n/**",
		"app/ui/**",
		"app/utils/**",
		"node_modules/**",
	],
	denyFiles: ["app/**/*.server.*", "app/**/*.test.*"],
	// Turning this off entirely (rather than fixing the map response, see
	// fetchAsset below) looked simpler but broke something else: with
	// sourceMaps off, the asset server refuses *every* .map request outright
	// — including for remix/component's own prebuilt dist files, which ship
	// with a real, valid, already-on-disk .map next to each .js and worked
	// fine before any of this. Turning it back on and fixing the response
	// instead (see fetchAsset) fixes the app's own maps without breaking
	// passthrough serving of maps this app doesn't generate at all.
	sourceMaps: isDevelopment ? "external" : undefined,
	minify: !isDevelopment,
	// Oldest browsers the PWA supports; newer syntax is lowered for them.
	target: { safari: "16", ios: "16", chrome: "109", firefox: "115" },
	// Production URLs carry a content hash (`entry.@w37eLV.ts`) and are served
	// `immutable`, which is what lets the service worker serve them cache-first
	// (sw.ts). Fingerprinting needs files that don't change on disk, so it's
	// off while watching in development (edits apply without a restart there),
	// where URLs stay stable.
	watch: isDevelopment,
	fingerprint: !isDevelopment,
	scripts: {
		define: {
			"process.env.NODE_ENV": JSON.stringify(
				isDevelopment ? "development" : "production",
			),
			BUILD_STAMP: JSON.stringify(buildStamp),
		},
	},
	onError(error) {
		console.error("Asset compilation failed", error)
	},
})

// Import map, module preloads and URL for the browser entry, rendered by
// <Document>. Bare and stable specifiers in served modules resolve through
// this import map (to fingerprinted URLs in production).
export const scriptEntry = await assetServer.getScriptEntry(
	"app/assets/entry.ts",
)

export const stylesheetHref = await assetServer.getHref("app/assets/app.css")

export const serviceWorkerHref = await assetServer.getHref("app/assets/sw.ts")

// Every module and stylesheet the browser can load — the entry, each client
// entry (add new clientEntry() modules here) and all their imports — for the
// service worker to cache on install, so a page from this release never has
// to fetch one of its files from a server that may already run the next
// release (whose URLs differ).
export const precacheAssets = await assetServer.getPreloads([
	"app/assets/entry.ts",
	"app/assets/app.css",
	"app/ui/app.tsx",
])

/**
 * The style compiler (lightningcss, under the hood) emits a literal
 * `"sourceRoot": null` in generated .css.map files instead of omitting the
 * key. Per the source map spec sourceRoot must be a string or absent —
 * Chrome silently ignores the null, but Safari logs "invalid sourceRoot"
 * for it. Strip it so the map is spec-compliant everywhere.
 *
 * Every branch below returns a *new* Response, never the original: reading
 * a Response's body (`.text()`) permanently consumes its stream, so
 * returning the same `response` object afterward — even unchanged — hands
 * the caller an already-disturbed stream. That crashed every non-CSS .map
 * request (JS/TS maps, including @remix-run/ui's own prebuilt ones, have
 * no `sourceRoot` at all, so they always hit the "no change needed"
 * branch) with `ERR_INVALID_STATE: ReadableStream is locked` deep in the
 * server's own response-sending code — surfacing to the browser as a bare
 * failed request. Dev-only: this whole helper is a no-op in production.
 */
async function fixSourceMapResponse(response: Response): Promise<Response> {
	// Null-body statuses (a conditional GET revalidating to 304 is the one
	// that actually happens here) can't carry a body at all per the Fetch
	// spec — the Response constructor throws if you hand it one along with
	// one of these statuses. Nothing to fix on an empty body anyway.
	if (
		response.status === 304 ||
		response.status === 204 ||
		response.status === 205
	) {
		return response
	}
	const text = await response.text()
	const init = {
		status: response.status,
		statusText: response.statusText,
		headers: response.headers,
	}

	let body: unknown
	try {
		body = JSON.parse(text)
	} catch {
		return new Response(text, init)
	}
	if (
		!body ||
		typeof body !== "object" ||
		(body as { sourceRoot?: unknown }).sourceRoot !== null
	) {
		return new Response(text, init)
	}
	const { sourceRoot: _sourceRoot, ...rest } = body as { sourceRoot: null }
	return new Response(JSON.stringify(rest), init)
}

export async function fetchAsset(request: Request): Promise<Response | null> {
	const response = await assetServer.fetch(request)
	if (!response) return null
	if (!new URL(request.url).pathname.endsWith(".map")) return response
	return fixSourceMapResponse(response)
}
