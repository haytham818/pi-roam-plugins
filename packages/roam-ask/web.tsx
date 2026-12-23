// The roam-ask web facet: the questionnaire's form in the transcript's card and the person's Inbox, and its texts.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { ChatBubbleIcon, requestForm } from "@earendil-works/pi-roam/v1/web";
import { AskForm } from "./ask-form.tsx";
import { AskRequest } from "./contract.ts";
import { messages } from "./messages.ts";

export default defineFacet((_host, self) => {
	requestForm(self, AskRequest, AskForm, {
		title: messages.message("cardTitle"),
		icon: ChatBubbleIcon,
		keepDraft: true,
	});
	self.contribute(Translations, messages.translations);
});
