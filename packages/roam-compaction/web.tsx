// The roam-compaction web facet: the Compaction settings entry in Pi's Settings and its translations.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { CompressIcon, thingPage } from "@earendil-works/pi-roam/v1/web";
import { CompactionSettings } from "./compaction-settings.tsx";
import { CompactionSettingsKind } from "./contract.ts";
import { messages } from "./messages.ts";

export default defineFacet((_host, self) => {
	thingPage(self, CompactionSettingsKind, {
		title: messages.message("kindTitle"),
		icon: CompressIcon,
		views: [],
		configuration: true,
		settings: { component: CompactionSettings },
	});
	self.contribute(Translations, messages.translations);
});
