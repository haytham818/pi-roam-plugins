// The roam-websearch web facet: the listed app in the switcher, its entry in the coding rail and its translations.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { appView, PublicIcon } from "@earendil-works/pi-roam/v1/web";
import { CodingRailSections } from "@earendil-works/pi-roam/v1/web/coding";
import { WebSearchApp } from "./contract.ts";
import { messages } from "./messages.ts";
import { roamWebSearchPlugin } from "./plugin.ts";
import { WebSearchAppView } from "./websearch-app.tsx";
import { WebSearchRailEntry } from "./websearch-rail-entry.tsx";

export default defineFacet((_host, self) => {
	appView(self, {
		id: WebSearchApp,
		title: messages.message("appTitle"),
		icon: PublicIcon,
		component: WebSearchAppView,
	});
	self.contribute(CodingRailSections, [
		{
			slot: "header",
			part: roamWebSearchPlugin.id("rail-entry"),
			// Saved secrets is 4: this sits directly below it.
			order: 5,
			component: WebSearchRailEntry,
		},
	]);
	self.contribute(Translations, messages.translations);
});
