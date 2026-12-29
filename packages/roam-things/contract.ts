// The roam-things public contract: the entries management app's id and the server board the page and the row menu call.

import { bool, method, NAME_MAX, nul, obj, Server, str, ThingId } from "@earendil-works/pi-roam/v1";
import { roamThingsPlugin } from "./plugin.ts";

/** The plugin's message catalog, for translations and messages. */
export { messages } from "./messages.ts";

/** The entries management app's view id. */
export const EntriesApp = roamThingsPlugin.app("entries");

/**
 * The owner's management of entries left behind in Pi, served on the server: rename one (in place, from the row menu)
 * and remove one whose kind is no longer registered. The owner is the only caller admitted.
 */
export const RoamThingsBoard = roamThingsPlugin.remote("board", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	methods: {
		/** Renames the entry `thing`: its name is a non-empty label. */
		rename: method(obj({ thing: ThingId, name: str({ min: 1, max: NAME_MAX }) }), nul()),
		/** Removes the entry `thing` if its kind is no longer registered; answers whether it was removed. */
		remove: method(obj({ thing: ThingId }), bool()),
	},
});
