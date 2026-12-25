// Server-only storage for roam-ask: the saved settings in one keyed document. The public contract never holds the
// stored copy.

import { bool, EpochMs, method, nul, obj, type Static, union } from "@earendil-works/pi-roam/v1";
import { roamAskPlugin } from "./plugin.ts";

/** The stored ask settings: whether Pi's built-in ask tool is blocked. */
export const StoredSettings = obj({
	blockBuiltinAsk: bool(),
	updatedAt: EpochMs,
});
export type StoredSettings = Static<typeof StoredSettings>;

/** The keyed document's value for the one key "settings": the settings, or none (defaults). */
export const SettingsEntry = obj({ settings: union([StoredSettings, nul()]) });

/** The one key of `SettingsDoc`. */
export const SETTINGS_KEY = "settings";

/** The saved ask settings, keyed by `SETTINGS_KEY`. */
export const SettingsDoc = roamAskPlugin.document("settings", {
	version: 1,
	schema: SettingsEntry,
	keyed: true,
	persist: true,
	initial: () => ({ settings: null }),
	checkpointWhen: () => true,
});

/** The server's one writer/reader for the plugin's settings document. */
export const AskStore = roamAskPlugin.local("store", {
	version: 1,
	params: {},
	members: {
		getSettings: method(obj({}), union([StoredSettings, nul()])),
		setSettings: method(obj({ settings: StoredSettings }), nul()),
	},
});
