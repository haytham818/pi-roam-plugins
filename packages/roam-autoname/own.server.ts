// Server-only storage for roam-autoname: the saved model setting and, per session, whether the one automatic
// naming at the first message has already been claimed.

import { bool, EpochMs, method, nul, obj, SessionId, type Static, union } from "@earendil-works/pi-roam/v1";
import { ModelChoiceOrNull } from "./contract.ts";
import { roamAutoNamePlugin } from "./plugin.ts";

/** The stored auto rename settings: the model choice, or none. */
export const StoredSettings = obj({
	model: ModelChoiceOrNull,
	updatedAt: EpochMs,
});
export type StoredSettings = Static<typeof StoredSettings>;

/** The keyed settings document's value for the one key "settings". */
export const SettingsEntry = obj({ settings: union([StoredSettings, nul()]) });

/** The one key of `SettingsDoc`. */
export const SETTINGS_KEY = "settings";

/** The saved auto rename settings, keyed by `SETTINGS_KEY`. */
export const SettingsDoc = roamAutoNamePlugin.document("settings", {
	version: 1,
	schema: SettingsEntry,
	keyed: true,
	persist: true,
	initial: () => ({ settings: null }),
	checkpointWhen: () => true,
});

/** One session's automatic naming state: true once the first-message naming has been claimed. */
export const SessionEntry = obj({ autoHandled: bool() });

/** A session's metadata, keyed by its session id. */
export const SessionsDoc = roamAutoNamePlugin.document("sessions", {
	version: 1,
	schema: SessionEntry,
	keyed: true,
	persist: true,
	initial: () => ({ autoHandled: false }),
	checkpointWhen: () => true,
});

/** The server's reader/writer for the plugin's settings and per-session state. */
export const AutoNameStore = roamAutoNamePlugin.local("store", {
	version: 1,
	params: {},
	members: {
		getSettings: method(obj({}), union([StoredSettings, nul()])),
		setSettings: method(obj({ settings: StoredSettings }), nul()),
		autoHandled: method(obj({ session: SessionId }), bool()),
		markAutoHandled: method(obj({ session: SessionId }), nul()),
	},
});
