import { createController } from "remix/router"
import { routes } from "../../routes.ts"
import { App } from "../../ui/app.tsx"
import { Document } from "../../ui/document.tsx"
import { manifestResponse } from "../manifest.ts"

export default createController(routes.doc, {
	actions: {
		show({ params, render, i18n: { lang } }) {
			return render(
				<Document
					lang={lang}
					manifestHref={routes.doc.manifest.href({ id: params.id })}
				>
					<App lang={lang} />
				</Document>,
			)
		},
		manifest({ params, i18n: { t } }) {
			return manifestResponse(t, routes.doc.show.href({ id: params.id }))
		},
	},
})
