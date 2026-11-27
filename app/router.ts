import { csp } from "remix/middleware/csp"
import { render } from "remix/middleware/render"
import { staticFiles } from "remix/middleware/static"
import { createRouter, type MiddlewareContext } from "remix/router"

import controller from "./actions/controller.tsx"
import docController from "./actions/doc/controller.tsx"
import syncController from "./actions/sync/controller.tsx"
import { assetServer } from "./assets.ts"
import { i18n } from "./middleware/i18n.ts"
import { routes } from "./routes.ts"

type AppContext = MiddlewareContext<
	[ReturnType<typeof csp>, ReturnType<typeof i18n>, ReturnType<typeof render>]
>

declare module "remix/router" {
	interface RouterTypes {
		context: AppContext
	}
}

export const router = createRouter<AppContext>({
	middleware: [
		// render() stamps this request's nonce on the generated <ImportMap>.
		csp({
			policy: ({ nonce }) => ({
				defaultSrc: ["'self'"],
				scriptSrc: ["'self'", `'nonce-${nonce}'`],
				frameAncestors: ["'none'"],
			}),
		}),
		staticFiles("./public", { index: false }),
		// Resolves Accept-Language once per request as context.i18n.
		i18n(),
		render({ assets: assetServer }),
	],
})

router.map(routes, controller)
router.map(routes.doc, docController)
router.map(routes.sync, syncController)
