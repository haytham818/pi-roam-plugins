// Server-only storage for roam-artideck: every session's Artideck activity in one persisted keyed document, in a
// local object of the plugin shared by the event route and the pages that read it.

import { arr, keyed, method, nul, obj, opt, SessionId, str } from "@earendil-works/pi-roam/v1";
import { ArtideckArtifact, ArtideckWaiting, MAX_RECENT_ARTIFACTS, MAX_WAITING_ARTIFACTS } from "./contract.ts";
import { roamArtideckPlugin } from "./plugin.ts";

/** One session's Artideck activity: what waits for the person, the recent checked artifacts and the library origin. */
export const SessionEntry = obj({
	waiting: arr(ArtideckWaiting, { max: MAX_WAITING_ARTIFACTS }),
	artifacts: arr(ArtideckArtifact, { max: MAX_RECENT_ARTIFACTS }),
	libraryUrl: str({ max: 4000 }),
});

/** Every session's Artideck activity, by session id; a session without an entry stands at none. */
export const SessionDoc = roamArtideckPlugin.document("sessions", {
	version: 1,
	schema: SessionEntry,
	keyed: true,
	persist: true,
	// One small value: a checkpoint each time keeps it a single row.
	checkpointWhen: () => true,
	initial: () => ({ waiting: [], artifacts: [], libraryUrl: "" }),
});

/**
 * The plugin's Artideck activity on the server: each session's entry by its id, and the three writes the integration
 * route makes when Artideck reports an event.
 */
export const ArtideckStore = roamArtideckPlugin.local("store", {
	version: 1,
	params: {},
	members: {
		states: keyed(SessionEntry),
		noteWaiting: method(obj({ session: SessionId, waiting: ArtideckWaiting }), nul()),
		clearWaiting: method(obj({ session: SessionId, artifact: str({ min: 1, max: 200 }) }), nul()),
		noteChecked: method(
			obj({
				session: SessionId,
				artifact: ArtideckArtifact,
				libraryUrl: opt(str({ max: 4000 })),
			}),
			nul(),
		),
	},
});
