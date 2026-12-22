// The roam-websearch web facet: its Settings entry and its translations.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { PublicIcon, thingPage } from "@earendil-works/pi-roam/v1/web";
import { WebSearchSettingsKind } from "./contract.ts";
import { messages } from "./messages.ts";
import { WebSearchSettings } from "./websearch-settings.tsx";

export default defineFacet((_host, self) => {
	thingPage(self, WebSearchSettingsKind, {
		title: messages.message("kindTitle"),
		icon: PublicIcon,
		views: [],
		configuration: true,
		settings: { component: WebSearchSettings },
	});
	self.contribute(Translations, messages.translations);
});
