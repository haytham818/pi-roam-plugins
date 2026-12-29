// The roam-compaction public contract: the compaction policy fields the owner saves for every session, the settings
// part's server object, the policy view a session's worker follows live, and the seeded settings thing.

import {
	admin,
	bool,
	EpochMs,
	int,
	method,
	nul,
	obj,
	opt,
	Server,
	type Static,
	union,
} from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { roamCompactionPlugin } from "./plugin.ts";

export { messages } from "./messages.ts";

/** Durable's defaults for automatic compaction (the policy when a field is left unset). */
export const COMPACTION_DEFAULTS = {
	enabled: true,
	reserveTokens: 16_384,
	keepRecentTokens: 20_000,
	backgroundTokens: 32_768,
} as const;

/** A saved compaction policy: each field left out uses Durable's default for it. */
export const CompactionPolicyValue = obj({
	enabled: opt(bool()),
	reserveTokens: opt(int({ min: 0 })),
	keepRecentTokens: opt(int({ min: 0 })),
	backgroundTokens: opt(int({ min: 0 })),
});
export type CompactionPolicyValue = Static<typeof CompactionPolicyValue>;

/** A saved compaction policy, or none (every field Durable's default). */
export const CompactionPolicyOrNull = union([CompactionPolicyValue, nul()]);

/** The compaction thresholds as the Settings part shows and edits them; null fields use Durable's defaults. */
export const CompactionSettingsView = obj({
	enabled: bool(),
	reserveTokens: union([int({ min: 0 }), nul()]),
	keepRecentTokens: union([int({ min: 0 }), nul()]),
	backgroundTokens: union([int({ min: 0 }), nul()]),
	updatedAt: EpochMs,
});
export type CompactionSettingsView = Static<typeof CompactionSettingsView>;

/** A settings change from the Settings part: every field, null using Durable's default. */
export const CompactionChange = obj({
	enabled: bool(),
	reserveTokens: union([int({ min: 0 }), nul()]),
	keepRecentTokens: union([int({ min: 0 }), nul()]),
	backgroundTokens: union([int({ min: 0 }), nul()]),
});
export type CompactionChange = Static<typeof CompactionChange>;

/** The settings part's server object, owner only. */
export const SettingsBoard = roamCompactionPlugin.remote("board", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	methods: {
		settings: method(obj({}), CompactionSettingsView),
		update: method(CompactionChange, CompactionSettingsView),
	},
});

/**
 * The saved compaction policy, live, for every session's worker: its harness contributes it as `HarnessSettings`'
 * `compaction` field (`null`: none saved, Durable's defaults apply).
 */
export const CompactionConfig = roamCompactionPlugin.remote("config", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { policy: CompactionPolicyOrNull },
});

/**
 * The compaction settings thing (kind `roam.compaction.settings`): one seeded in Pi, visible to people at Admin. Its
 * Settings part edits the thresholds every session's automatic compaction uses.
 */
export const CompactionSettingsKind = roamCompactionPlugin.thing("settings", {
	version: 1,
	seed: { name: "Compaction", input: {} },
	input: obj({}),
	ticks: {
		view: { label: messages.message("tickView"), for: "people", atLeast: admin, gives: [] },
	},
});
