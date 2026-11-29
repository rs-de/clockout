import type { Handle } from "remix/component"

import { routes } from "../routes.ts"
import type { Translator } from "../utils/i18n.ts"
import { Coffee } from "./coffee.tsx"

export function Navbar(handle: Handle<{ t: Translator }>) {
	return () => (
		<nav class="app-nav">
			<div class="app-nav__brand-wrapper">
				<a href={routes.home.href()}>
					<div class="app-nav__brand-row">
						<img
							width={80}
							height={40}
							alt="ClockOut"
							src="/logo.svg"
							class="app-nav__logo"
						/>
						<b>ClockOut</b>
					</div>
					<div class="app-nav__brand-sub">
						<small>Simple time tracking</small>
					</div>
				</a>
			</div>
			<Coffee t={handle.props.t} />
		</nav>
	)
}
