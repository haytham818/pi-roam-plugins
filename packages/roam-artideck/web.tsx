// The roam-artideck web facet: the session header item and Artideck pane that show a session's artifacts, the
// Artideck Settings part, and the plugin's texts.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { appView, DescriptionIcon, thingPage } from "@earendil-works/pi-roam/v1/web";
import { CodingRailSections } from "@earendil-works/pi-roam/v1/web/coding";
import { SessionParts, sidePart } from "@earendil-works/pi-roam/v1/web/transcript";
import { ArtideckLibraryAppView } from "./artideck-library.tsx";
import { ArtideckPaneView } from "./artideck-pane.tsx";
import { ArtideckRailEntry } from "./artideck-rail-entry.tsx";
import { ArtideckSessionHeader } from "./artideck-session-header.tsx";
import { ArtideckSettings } from "./artideck-settings.tsx";
import { ArtideckLibraryApp, ArtideckSettingsKind } from "./contract.ts";
import { messages } from "./messages.ts";
import { ArtideckPane, artideckPaneRoute } from "./pane.ts";
import { roamArtideckPlugin } from "./plugin.ts";

export default defineFacet((_host, self) => {
	appView(self, {
		id: ArtideckLibraryApp,
		title: messages.message("libraryTitle"),
		icon: DescriptionIcon,
		component: ArtideckLibraryAppView,
	});
	thingPage(self, ArtideckSettingsKind, {
		title: messages.message("kindTitle"),
		icon: DescriptionIcon,
		views: [],
		configuration: true,
		settings: { component: ArtideckSettings },
	});
	self.contribute(CodingRailSections, [
		{
			slot: "header",
			part: roamArtideckPlugin.id("rail-entry"),
			// Search is 2, AI 余额 (Roam Quota) is 3: this sits directly below it.
			order: 4,
			component: ArtideckRailEntry,
		},
	]);
	self.contribute(SessionParts, [
		{
			slot: "header",
			part: roamArtideckPlugin.id("session-header"),
			component: ArtideckSessionHeader,
		},
		sidePart({
			token: ArtideckPane,
			title: messages.message("paneTitle"),
			icon: DescriptionIcon,
			component: ArtideckPaneView,
			route: artideckPaneRoute,
		}),
	]);
	self.contribute(Translations, messages.translations);
});
