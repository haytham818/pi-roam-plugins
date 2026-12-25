// The roam-websearch web facet: its Settings entry and its translations.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { CheckRow, PublicIcon, thingPage } from "@earendil-works/pi-roam/v1/web";
import { switchesPage } from "@earendil-works/pi-roam/v1/web/harness";
import { SEARCH_SWITCHES, SearchKind, WebSearchSettingsKind } from "./contract.ts";
import { messages } from "./messages.ts";
import { WebSearchSettings } from "./websearch-settings.tsx";

export default defineFacet((_host, self) => {
	switchesPage(self, SearchKind, {
		title: messages.message("toolsTitle"),
		icon: PublicIcon,
		makeRow: CheckRow,
		note: messages.message("toolsNote"),
		hiddenLine: messages.message("toolsHidden"),
		switches: SEARCH_SWITCHES,
		labels: {
			search: { label: messages.message("toolSearch"), line: messages.message("toolSearchLine") },
		},
	});
	thingPage(self, WebSearchSettingsKind, {
		title: messages.message("kindTitle"),
		icon: PublicIcon,
		views: [],
		configuration: true,
		settings: { component: WebSearchSettings },
	});
	self.contribute(Translations, messages.translations);
});
