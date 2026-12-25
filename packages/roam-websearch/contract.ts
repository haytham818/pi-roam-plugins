// The roam-websearch public contract: the supported search providers, the search result the agents' tool answers, the
// settings the owner's Settings part reads and changes, and the requests between it or a session's worker and the
// server. API keys never come back through any answer or result.

import {
	admin,
	arr,
	bool,
	EpochMs,
	int,
	method,
	nul,
	obj,
	oneOf,
	opt,
	Server,
	SessionId,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { toolSwitches } from "@earendil-works/pi-roam/v1/harness";
import { messages } from "./messages.ts";
import { roamWebSearchPlugin } from "./plugin.ts";

export { messages } from "./messages.ts";

/** The web search providers this plugin talks to. */
export const SearchProvider = oneOf("exa", "tavily");
export type SearchProvider = Static<typeof SearchProvider>;

/** The most results one search asks for, and the count when none is given. */
export const MAX_SEARCH_COUNT = 20;
export const DEFAULT_SEARCH_COUNT = 5;

/** One page a search found. */
export const SearchResult = obj({
	title: str(),
	url: str(),
	snippet: str(),
	published: union([str(), nul()]),
});
export type SearchResult = Static<typeof SearchResult>;

/** What a search answers: the provider that served it and the pages found. */
export const SearchAnswer = obj({
	provider: SearchProvider,
	query: str(),
	results: arr(SearchResult),
});
export type SearchAnswer = Static<typeof SearchAnswer>;

/** A search request from a session's worker. */
export const SearchQuery = obj({
	query: str({ min: 1, max: 2000 }),
	count: opt(int({ min: 1, max: MAX_SEARCH_COUNT })),
});
export type SearchQuery = Static<typeof SearchQuery>;

/** The saved settings as the owner's Settings part shows them: never the API key. */
export const SearchSettings = obj({
	provider: SearchProvider,
	hasKey: bool(),
	updatedAt: EpochMs,
});
export type SearchSettings = Static<typeof SearchSettings>;

/** A settings change from the Settings part: an API key is passed once and never returned. */
export const SettingsChange = obj({
	provider: SearchProvider,
	apiKey: opt(str({ min: 1, max: 4000 })),
	clearKey: opt(bool()),
});
export type SettingsChange = Static<typeof SettingsChange>;

/** The settings part's server object, owner only. */
export const SettingsBoard = roamWebSearchPlugin.remote("board", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	methods: {
		settings: method(obj({}), SearchSettings),
		update: method(SettingsChange, SearchSettings),
	},
});

/** What a session's worker asks the server to search for. */
export const WebSearch = roamWebSearchPlugin.remote("query", {
	version: 1,
	params: { session: SessionId },
	hostAddress: () => Server(),
	admission: obj({}),
	methods: {
		search: method(SearchQuery, SearchAnswer),
	},
});

/** The web search tools' switches, in the order Settings shows them. */
export const SEARCH_SWITCHES = ["search"] as const;

/**
 * The web search tools kind (`roam.websearch.search`, an agent tools kind): one switch per tool (`search`), seeded in
 * Pi as "Web search tools". Its agent form is the namespace the tool lives under (`roam__websearch__search`).
 */
export const SearchKind = roamWebSearchPlugin.thing("search", toolSwitches(SEARCH_SWITCHES, "Web search tools"));

/**
 * The web search settings thing (kind `roam.websearch.settings`): one seeded in Pi, visible to people at Admin. Its
 * Settings part chooses the provider and saves, replaces or removes its API key in Pi's vault.
 */
export const WebSearchSettingsKind = roamWebSearchPlugin.thing("settings", {
	version: 1,
	seed: { name: "Web search", input: {} },
	input: obj({}),
	ticks: {
		view: { label: messages.message("tickView"), for: "people", atLeast: admin, gives: [] },
	},
});

/** The names of the tool the agents use, as installed under the kind's agent form. */
export const SEARCH_TOOL = "roam__websearch__search__search";

/** The kind's agent namespace (for the prompt and tests). */
export const SEARCH_NAMESPACE = "roam__websearch__search";
