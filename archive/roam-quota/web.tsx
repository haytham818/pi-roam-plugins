// The roam-quota web facet: the listed app in the switcher, its entry in the coding rail and
// its translations.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { appView, MonitoringIcon } from "@earendil-works/pi-roam/v1/web";
import { CodingRailSections } from "@earendil-works/pi-roam/v1/web/coding";
import { QuotaApp } from "./contract.ts";
import { messages } from "./messages.ts";
import { roamQuotaPlugin } from "./plugin.ts";
import { QuotaAppView } from "./quota-app.tsx";
import { QuotaRailEntry } from "./quota-rail-entry.tsx";

export default defineFacet((_host, self) => {
	appView(self, {
		id: QuotaApp,
		title: messages.message("appTitle"),
		icon: MonitoringIcon,
		component: QuotaAppView,
	});
	self.contribute(CodingRailSections, [
		{
			slot: "header",
			part: roamQuotaPlugin.id("rail-entry"),
			// Search is 2: this sits directly below it.
			order: 3,
			component: QuotaRailEntry,
		},
	]);
	self.contribute(Translations, messages.translations);
});
