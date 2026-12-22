// Server-only storage for roam-websearch: the saved settings in one keyed document, and a hidden thing kind so the
// API key lives in Pi's vault and goes with its thing. Neither the settings document nor the public contract ever
// holds a key value.

import { EpochMs, method, nul, obj, type Static, str, ThingId, union } from "@earendil-works/pi-roam/v1";
import { SearchProvider } from "./contract.ts";
import { roamWebSearchPlugin } from "./plugin.ts";

/** The stored web search settings: the provider and where its API key lives in Pi's vault. */
export const StoredSettings = obj({
	provider: SearchProvider,
	keyThing: union([ThingId, nul()]),
	keyToken: union([str({ min: 1, max: 200 }), nul()]),
	updatedAt: EpochMs,
});
export type StoredSettings = Static<typeof StoredSettings>;

/** The keyed document's value for the one key "settings": the settings, or none (defaults). */
export const SettingsEntry = obj({ settings: union([StoredSettings, nul()]) });

/** The one key of `SettingsDoc`. */
export const SETTINGS_KEY = "settings";

/** The saved web search settings, keyed by `SETTINGS_KEY`. */
export const SettingsDoc = roamWebSearchPlugin.document("settings", {
	version: 1,
	schema: SettingsEntry,
	keyed: true,
	persist: true,
	initial: () => ({ settings: null }),
	checkpointWhen: () => true,
});

/** The server's one writer/reader for the plugin's settings document. */
export const WebSearchStore = roamWebSearchPlugin.local("store", {
	version: 1,
	params: {},
	members: {
		getSettings: method(obj({}), union([StoredSettings, nul()])),
		setSettings: method(obj({ settings: StoredSettings }), nul()),
	},
});

/** A hidden thing holding a saved API key in Pi's vault; it has no page and no ticks. */
export const SearchKeyKind = roamWebSearchPlugin.thing("key", {
	version: 1,
	ticks: {},
	input: obj({}),
});
