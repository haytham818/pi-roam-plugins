// The roam-websearch public contract: the supported search providers, the search result the agents' tool answers, the
// settings the owner's page reads and changes, and the requests between the page or a session's worker and the server.
// API keys never come back through any answer or result.

import {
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
import { roamWebSearchPlugin } from "./plugin.ts";

export { messages } from "./messages.ts";

/** The web search providers this plugin talks to. */
export const SearchProvider = oneOf("exa", "tavily");
export type SearchProvider = Static<typeof SearchProvider>;

/** The most results one search asks for, and the count when none is given. */
export const MAX_SEARCH_COUNT = 20;
export const DEFAULT_SEARCH_COUNT = 5;

/** The app id of the web search settings page. */
export const WebSearchApp = roamWebSearchPlugin.app("app");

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

/** The saved settings as the owner's page shows them: never the API key. */
export const SearchSettings = obj({
	provider: SearchProvider,
	hasKey: bool(),
	updatedAt: EpochMs,
});
export type SearchSettings = Static<typeof SearchSettings>;

/** A settings change from the page: an API key is passed once and never returned. */
export const SettingsChange = obj({
	provider: SearchProvider,
	apiKey: opt(str({ min: 1, max: 4000 })),
	clearKey: opt(bool()),
});
export type SettingsChange = Static<typeof SettingsChange>;

/** The settings page's server object, owner only. */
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

/**
 * The web search kind (`roam.websearch.search`): its agent form is the namespace the search tool lives under
 * (`roam__websearch__search`). No thing of it is made: it carries the agents' tools only.
 */
export const SearchKind = roamWebSearchPlugin.thing("search", {
	version: 1,
	ticks: {},
	input: obj({}),
});

/** The names of the tool the agents use, as installed under the kind's agent form. */
export const SEARCH_TOOL = "roam__websearch__search__search";

/** The kind's agent namespace (for the prompt and tests). */
export const SEARCH_NAMESPACE = "roam__websearch__search";
