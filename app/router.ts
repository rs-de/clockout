import { render } from "remix/middleware/render"
import { staticFiles } from "remix/middleware/static"
import { createRouter, type MiddlewareContext } from "remix/router"

import controller from "./actions/controller.tsx"
import docController from "./actions/doc/controller.tsx"
import syncController from "./actions/sync/controller.tsx"
import { assetServer } from "./assets.ts"
import { routes } from "./routes.ts"

type AppContext = MiddlewareContext<[ReturnType<typeof render>]>

declare module "remix/router" {
	interface RouterTypes {
		context: AppContext
	}
}

export const router = createRouter<AppContext>({
	middleware: [
		staticFiles("./public", { index: false }),
		render({ assets: assetServer }),
	],
})

router.map(routes, controller)
router.map(routes.doc, docController)
router.map(routes.sync, syncController)
