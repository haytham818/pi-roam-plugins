// The roam-quota web facet: the listed app in the switcher and its translations.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { appView, MonitoringIcon } from "@earendil-works/pi-roam/v1/web";
import { QuotaApp } from "./contract.ts";
import { messages } from "./messages.ts";
import { QuotaAppView } from "./quota-app.tsx";

export default defineFacet((_host, self) => {
	appView(self, {
		id: QuotaApp,
		title: messages.message("appTitle"),
		icon: MonitoringIcon,
		component: QuotaAppView,
	});
	self.contribute(Translations, messages.translations);
});
