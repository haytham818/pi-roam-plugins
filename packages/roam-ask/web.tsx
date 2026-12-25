// The roam-ask web facet: the questionnaire's form in the transcript's card and the person's Inbox, the ask tools'
// Settings entry, the ask settings entry, and its texts.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { ChatBubbleIcon, CheckRow, requestForm, thingPage } from "@earendil-works/pi-roam/v1/web";
import { switchesPage } from "@earendil-works/pi-roam/v1/web/harness";
import { AskForm } from "./ask-form.tsx";
import { AskSettings } from "./ask-settings.tsx";
import { ASK_SWITCHES, AskRequest, AskSettingsKind, AskToolsKind } from "./contract.ts";
import { messages } from "./messages.ts";

export default defineFacet((_host, self) => {
	requestForm(self, AskRequest, AskForm, {
		title: messages.message("cardTitle"),
		icon: ChatBubbleIcon,
		keepDraft: true,
	});
	switchesPage(self, AskToolsKind, {
		title: messages.message("toolsTitle"),
		icon: ChatBubbleIcon,
		makeRow: CheckRow,
		note: messages.message("toolsNote"),
		hiddenLine: messages.message("toolsHidden"),
		switches: ASK_SWITCHES,
		labels: {
			ask: { label: messages.message("toolAsk"), line: messages.message("toolAskLine") },
		},
	});
	thingPage(self, AskSettingsKind, {
		title: messages.message("settingsTitle"),
		icon: ChatBubbleIcon,
		views: [],
		configuration: true,
		settings: { component: AskSettings },
	});
	self.contribute(Translations, messages.translations);
});
