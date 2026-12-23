// The roam-autoname web facet: the Settings entry, the conversation rail's Auto rename menu item, the page hold that
// keeps the page host for that item's call, and the translations.

import { defineFacet, invalid, Translations } from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { AutoAwesomeIcon, pageHold, thingPage, useHost } from "@earendil-works/pi-roam/v1/web";
import { CodingRailActions, type RailAction } from "@earendil-works/pi-roam/v1/web/coding";
import { useEffect } from "react";
import { AutoNameSettings } from "./autoname-settings.tsx";
import { AutoName, AutoNameSettingsKind } from "./contract.ts";
import { messages } from "./messages.ts";
import { roamAutoNamePlugin } from "./plugin.ts";

/** The page host as the page hold saw it, for the rail action's call (the action runs outside React). */
let pageHost: ReturnType<typeof useHost> | undefined;

function AutoNameHostHold() {
	const host = useHost();
	useEffect(() => {
		pageHost = host;
		return () => {
			if (pageHost === host) pageHost = undefined;
		};
	}, [host]);
	return null;
}

export const AUTO_RENAME_ACTION: RailAction = {
	id: roamAutoNamePlugin.id("auto-rename"),
	title: messages.message("autoRename"),
	order: 35,
	icon: AutoAwesomeIcon,
	appliesTo: (row) => row.kind === "workspace" && row.workspaceKind === SessionWorkspace.name,
	run: async (row, context) => {
		if (row.kind !== "workspace") return;
		const host = pageHost;
		if (host === undefined) {
			throw invalid("args", "roam-autoname: the page is not ready to rename conversations", {
				message: messages.message("notReady"),
			});
		}
		// The row is a session workspace; its id is its session id.
		const ref = await host.get(AutoName, { session: row.workspace as never }, context);
		try {
			await ref.regenerate({}, context);
		} finally {
			ref.release();
		}
	},
};

export default defineFacet((_host, self) => {
	thingPage(self, AutoNameSettingsKind, {
		title: messages.message("kindTitle"),
		icon: AutoAwesomeIcon,
		views: [],
		configuration: true,
		settings: { component: AutoNameSettings },
	});
	self.contribute(CodingRailActions, [AUTO_RENAME_ACTION]);
	pageHold(self, AutoNameHostHold);
	self.contribute(Translations, messages.translations);
});
