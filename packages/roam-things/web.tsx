// The roam-things web facet: the Entries app, its Global settings row, the page hold for row menus, and the
// ChoiceRow replacement that adds Delete to entries left behind by uninstalled plugins.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import {
	appView,
	ChoiceRow,
	Components,
	componentOf,
	LayersIcon,
	PiSettings,
	pageHold,
} from "@earendil-works/pi-roam/v1/web";
import { EnhancedChoiceRow } from "./choice-row.tsx";
import { EntriesApp } from "./contract.ts";
import { BoardHold, EntriesAppView, EntriesSettingRow } from "./entries-app.tsx";
import { messages } from "./messages.ts";
import { roamThingsPlugin } from "./plugin.ts";

export default defineFacet((_host, self) => {
	appView(self, {
		id: EntriesApp,
		title: messages.message("title"),
		icon: LayersIcon,
		component: EntriesAppView,
		listed: false,
	});
	self.contribute(PiSettings, [
		{ slot: "things", part: roamThingsPlugin.id("entries"), order: 50, component: EntriesSettingRow },
	]);
	pageHold(self, BoardHold);
	self.contribute(Components, [componentOf(ChoiceRow, EnhancedChoiceRow, { replaces: true })]);
	self.contribute(Translations, messages.translations);
});
