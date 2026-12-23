// The roam-artideck public contract: Artideck's waiting and recent artifacts per session, the settings status the
// owner's Settings part reads, and the seeded settings kind.

import {
	admin,
	arr,
	bool,
	EpochMs,
	int,
	lit,
	method,
	obj,
	Server,
	SessionId,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { roamArtideckPlugin } from "./plugin.ts";

export { messages } from "./messages.ts";

/** Where Artideck's local library listens when no artifact told us another origin. */
export const DEFAULT_LIBRARY_URL = "http://localhost:27319";

/** The app id of the Artideck library page (the coding rail's entry opens it). */
export const ArtideckLibraryApp = roamArtideckPlugin.app("library");

/** The most recent artifacts one session keeps in view. */
export const MAX_RECENT_ARTIFACTS = 12;

/** The most artifacts one session shows as waiting for the person. */
export const MAX_WAITING_ARTIFACTS = 12;

/** An Artideck artifact whose questions, choices or verdicts wait for the person. */
export const ArtideckWaiting = obj({
	artifact: str({ min: 1, max: 200 }),
	title: str({ max: 400 }),
	count: int({ min: 0, max: 100_000 }),
	since: EpochMs,
});
export type ArtideckWaiting = Static<typeof ArtideckWaiting>;

/** An Artideck artifact the agent checked in a session, with the link its check printed. */
export const ArtideckArtifact = obj({
	artifact: str({ min: 1, max: 200 }),
	title: str({ max: 400 }),
	type: str({ max: 40 }),
	url: str({ max: 4000 }),
	checkedAt: EpochMs,
});
export type ArtideckArtifact = Static<typeof ArtideckArtifact>;

/**
 * Session `session`'s Artideck activity, live on the server: the artifacts waiting for the person, the recent artifacts
 * the agent checked, and the library's origin. A person let in on the session's agent thing reads it; the server's
 * route writes it.
 */
export const ArtideckSession = roamArtideckPlugin.remote("session", {
	version: 1,
	params: { session: SessionId },
	hostAddress: () => Server(),
	admission: obj({}),
	state: {
		waiting: arr(ArtideckWaiting, { max: MAX_WAITING_ARTIFACTS }),
		artifacts: arr(ArtideckArtifact, { max: MAX_RECENT_ARTIFACTS }),
		libraryUrl: str({ max: 4000 }),
	},
});

/** The Artideck command line as the Settings part shows it. */
export const ArtideckCli = obj({ found: bool(), path: str(), version: str() });
export type ArtideckCli = Static<typeof ArtideckCli>;

/** The Artideck integration folder as the Settings part shows it. */
export const ArtideckIntegration = obj({ installed: bool(), path: str(), version: str() });
export type ArtideckIntegration = Static<typeof ArtideckIntegration>;

/** What the Settings part shows of this machine's Artideck installation. */
export const ArtideckStatus = obj({
	cli: ArtideckCli,
	integration: ArtideckIntegration,
	piUrl: str(),
	libraryUrl: str(),
});
export type ArtideckStatus = Static<typeof ArtideckStatus>;

/** What installing the integration came to. */
export const InstallResult = union([
	obj({ kind: lit("installed"), status: ArtideckStatus }),
	obj({ kind: lit("failed"), error: str({ max: 2000 }) }),
]);
export type InstallResult = Static<typeof InstallResult>;

/** The Artideck settings part's server object, owner only. */
export const SettingsBoard = roamArtideckPlugin.remote("board", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	methods: {
		status: method(obj({}), ArtideckStatus),
		installIntegration: method(obj({}), InstallResult),
	},
});

/**
 * The Artideck settings thing (kind `roam.artideck.settings`): one seeded in Pi, visible to people at Admin. Its
 * Settings part shows the CLI and integration status and installs the Pi Roam integration into Artideck.
 */
export const ArtideckSettingsKind = roamArtideckPlugin.thing("settings", {
	version: 1,
	seed: { name: "Artideck", input: {} },
	input: obj({}),
	ticks: {
		view: { label: messages.message("tickView"), for: "people", atLeast: admin, gives: [] },
	},
});
