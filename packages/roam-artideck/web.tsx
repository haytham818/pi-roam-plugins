// The roam-artideck web facet: the session header item and Artideck pane that show a session's artifacts, the
// Artideck Settings part, and the plugin's texts.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { DescriptionIcon, thingPage, plugin as webPlugin } from "@earendil-works/pi-roam/v1/web";
import { SessionParts, sidePart } from "@earendil-works/pi-roam/v1/web/transcript";
import { ArtideckPaneView } from "./artideck-pane.tsx";
import { ArtideckSessionHeader } from "./artideck-session-header.tsx";
import { ArtideckSettings } from "./artideck-settings.tsx";
import { ArtideckSettingsKind } from "./contract.ts";
import { messages } from "./messages.ts";
import { roamArtideckPlugin } from "./plugin.ts";

const artideckWeb = webPlugin("roam.artideck");

/** The Artideck pane, a side entry of `SessionParts` listing a session's waiting and recent artifacts. */
const ArtideckPane = artideckWeb.sidePart<undefined>("pane");

export default defineFacet((_host, self) => {
	thingPage(self, ArtideckSettingsKind, {
		title: messages.message("kindTitle"),
		icon: DescriptionIcon,
		views: [],
		configuration: true,
		settings: { component: ArtideckSettings },
	});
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
		}),
	]);
	self.contribute(Translations, messages.translations);
});
