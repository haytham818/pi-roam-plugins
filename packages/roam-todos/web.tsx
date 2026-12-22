// The roam-todos web facet: the conversation's dock with the task list's place above the composer (replacing
// `TranscriptDock`), the composer's part that fills that place with the session's list, and the plugin's texts.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { Components, componentOf } from "@earendil-works/pi-roam/v1/web";
import { composerPart, TranscriptDock } from "@earendil-works/pi-roam/v1/web/transcript";
import { messages } from "./messages.ts";
import { roamTodosPlugin } from "./plugin.ts";
import { TodosDock } from "./todos-dock.tsx";
import { TodosConnector } from "./todos-panel.tsx";

export default defineFacet((_host, self) => {
	self.contribute(Components, [componentOf(TranscriptDock, TodosDock, { replaces: true })]);
	// The composer's row under its frame: the part itself draws nothing there (it is a portal), so the row keeps no
	// room while it has no other part (the composer's own rule hides it with nothing drawn in it).
	composerPart(self, { slot: "below", part: roamTodosPlugin.id("list"), component: TodosConnector });
	self.contribute(Translations, messages.translations);
});
