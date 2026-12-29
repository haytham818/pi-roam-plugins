// Server-only storage for roam-compaction: the saved compaction policy in one keyed document. The public contract
// never holds the stored copy with its update time.

import { EpochMs, keyed, method, nul, obj, type Static, union } from "@earendil-works/pi-roam/v1";
import { CompactionPolicyOrNull } from "./contract.ts";
import { roamCompactionPlugin } from "./plugin.ts";

/** The stored compaction settings: the policy (null: every field Durable's default). */
export const StoredSettings = obj({
	policy: CompactionPolicyOrNull,
	updatedAt: EpochMs,
});
export type StoredSettings = Static<typeof StoredSettings>;

/** The keyed document's value for the one key "settings": the settings, or none. */
export const SettingsEntry = obj({ settings: union([StoredSettings, nul()]) });

/** The one key of `SettingsDoc`. */
export const SETTINGS_KEY = "settings";

/** The saved compaction settings, keyed by `SETTINGS_KEY`. */
export const SettingsDoc = roamCompactionPlugin.document("settings", {
	version: 1,
	schema: SettingsEntry,
	keyed: true,
	persist: true,
	initial: () => ({ settings: null }),
	checkpointWhen: () => true,
});

/** The server's reader/writer for the plugin's settings document, and its live keyed member for the worker's view. */
export const CompactionStore = roamCompactionPlugin.local("store", {
	version: 1,
	params: {},
	members: {
		settings: keyed(SettingsEntry),
		getSettings: method(obj({}), union([StoredSettings, nul()])),
		setSettings: method(obj({ settings: StoredSettings }), nul()),
	},
});
