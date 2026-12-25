// The roam-autoname public contract: the model setting, the owner-only settings object, the page's manual rename
// request, the worker-hosted regenerate object, and the server object the session's worker uses to read its settings,
// claim the first-message naming and apply the server-side rename.

import {
	admin,
	bool,
	EpochMs,
	method,
	nul,
	obj,
	oneOf,
	Server,
	Session,
	SessionId,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { messages } from "./messages.ts";
import { roamAutoNamePlugin } from "./plugin.ts";

export { messages } from "./messages.ts";

/** A model choice, or none while auto rename has no model configured. */
export const ModelChoiceOrNull = union([ModelChoice, nul()]);
export type ModelChoiceOrNull = Static<typeof ModelChoiceOrNull>;

/** The saved auto rename settings as the Settings part shows them. */
export const AutoNameSettings = obj({
	model: ModelChoiceOrNull,
	updatedAt: EpochMs,
});
export type AutoNameSettings = Static<typeof AutoNameSettings>;

/** A settings change from the Settings part: the model chosen, or `null` to clear it. */
export const SettingsChange = obj({
	model: ModelChoiceOrNull,
});
export type SettingsChange = Static<typeof SettingsChange>;

/** The settings part's server object, owner only. */
export const SettingsBoard = roamAutoNamePlugin.remote("board", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	methods: {
		settings: method(obj({}), AutoNameSettings),
		update: method(SettingsChange, AutoNameSettings),
	},
});

/** Where the rename came from: the first message's automatic naming, or a person choosing Auto rename. */
export const RenameSource = oneOf("auto", "manual");
export type RenameSource = Static<typeof RenameSource>;

/** A rename's answer: the name written to the session. */
export const RenameAnswer = obj({ name: str() });
export type RenameAnswer = Static<typeof RenameAnswer>;

/** The page's manual request, on the server: regenerates a name from the conversation and renames the session. */
export const AutoName = roamAutoNamePlugin.remote("manual", {
	version: 1,
	params: { session: SessionId },
	hostAddress: () => Server(),
	admission: obj({}),
	methods: {
		regenerate: method(obj({}), RenameAnswer),
	},
});

/** A session's worker's manual regenerate request, served on its own worker for the server alone. */
export const AutoNameWorker = roamAutoNamePlugin.remote("worker-regenerate", {
	version: 1,
	params: { session: SessionId },
	hostAddress: ({ session }) => Session({ session }),
	admission: obj({}),
	methods: {
		regenerate: method(obj({}), RenameAnswer),
	},
});

/** What `claimAuto` answers: whether this was the session's first naming attempt, and the configured model then. */
export const AutoClaim = obj({
	first: bool(),
	model: ModelChoiceOrNull,
});
export type AutoClaim = Static<typeof AutoClaim>;

/**
 * The server object the session's own worker uses: reads the configured model, claims the one automatic naming per
 * session, and applies the rename as the server. Admitted to the server and to the session's own worker only.
 */
export const AutoNameSession = roamAutoNamePlugin.remote("session-state", {
	version: 1,
	params: { session: SessionId },
	hostAddress: () => Server(),
	admission: obj({}),
	methods: {
		configuration: method(obj({}), ModelChoiceOrNull),
		claimAuto: method(obj({}), AutoClaim),
		apply: method(obj({ name: str({ min: 1, max: 200 }), source: RenameSource }), RenameAnswer),
	},
});

/**
 * The auto rename settings thing (kind `roam.autoname.settings`): one seeded in Pi, visible to people at Admin. Its
 * Settings part chooses the model used for naming conversations.
 */
export const AutoNameSettingsKind = roamAutoNamePlugin.thing("settings", {
	version: 1,
	seed: { name: "Auto rename", input: {} },
	input: obj({}),
	ticks: {
		view: { label: messages.message("tickView"), for: "people", atLeast: admin, gives: [] },
	},
});
