// The roam-websearch plugin on a session's worker: the agents' `search` tool behind code mode under the search
// kind's namespace, and a prompt section naming it. The tool asks the server through `WebSearch`; the API key never
// reaches the worker.

import { contribute, defineFacet, int, obj, opt, type SessionId, str } from "@earendil-works/pi-roam/v1";
import { chord, defineExtension, section, WorkerRuntime } from "@earendil-works/pi-roam/v1/worker";
import {
	answered,
	defineTool,
	HarnessPlugins,
	switchedTools,
	switchesTools,
} from "@earendil-works/pi-roam/v1/worker/harness";
import {
	DEFAULT_SEARCH_COUNT,
	MAX_SEARCH_COUNT,
	SEARCH_NAMESPACE,
	SEARCH_SWITCHES,
	SEARCH_TOOL,
	SearchAnswer,
	SearchKind,
	WebSearch,
} from "./contract.ts";
import { roamWebSearchPlugin } from "./plugin.ts";

/** What the model is told about web search (English: prompts are never translated). */
const SEARCH_TEXT =
	`Web search is available in code mode under \`${SEARCH_NAMESPACE}\` (\`api("${SEARCH_NAMESPACE}")\`): ` +
	`\`${SEARCH_NAMESPACE}__search({ query, count? })\` searches the web with the provider the Pi's owner saved ` +
	"(Exa or Tavily) and answers `{ provider, query, results: [{ title, url, snippet, published }] }`. Cite the URLs " +
	"you use. If it fails because no API key is saved, tell the person to save one in Pi Settings under Web search; " +
	"never ask for an API key in chat.";

/** The namespace's one line in every request (`api()`'s description). */
const SEARCH_DESCRIPTION = "Web search: searches the web through the provider the Pi's owner saved (Exa or Tavily).";

const INSTRUCTIONS =
	"search runs on the Pi's server with the provider and API key the owner saved in Pi Settings under Web search (Exa " +
	"or Tavily): the key never reaches this session. `query` is what to find; `count` (1 to 20, default 5) is the " +
	"most results. Answers `{ provider, query, results: [{ title, url, snippet, published }] }`. A failure saying no " +
	"API key is saved: ask the person to save one in Pi Settings under Web search, never in chat.";

function searchTool(session: SessionId) {
	return defineTool({
		name: SEARCH_TOOL,
		description:
			"Searches the web through the Pi's configured provider (Exa or Tavily) and answers `{ provider, query, " +
			"results: [{ title, url, snippet, published }] }`. `query` is what to find; `count` (1 to " +
			`${MAX_SEARCH_COUNT}, default ${DEFAULT_SEARCH_COUNT}) is the most results.`,
		parameters: obj({
			query: str({ min: 1, max: 2000 }),
			count: opt(int({ min: 1, max: MAX_SEARCH_COUNT })),
		}),
		structuredOutputSchema: SearchAnswer,
		execute: async ({ query, count }, _api, context) =>
			answered(
				await chord(async (ctx) => (await ctx.get(WebSearch, { session })).search({ query, count }, ctx), context),
			),
	});
}

export default defineFacet((host) => {
	contribute(host, roamWebSearchPlugin.id("agent"), (self) => {
		const session = self.registry(WorkerRuntime).value.session;
		switchedTools(self, SearchKind, [searchTool(session)]);
		switchesTools(self, SearchKind, {
			description: SEARCH_DESCRIPTION,
			instructions: INSTRUCTIONS,
			names: SEARCH_SWITCHES,
			seed: "Web search tools",
		});
		self.contribute(HarnessPlugins, [
			defineExtension({
				name: roamWebSearchPlugin.id("agent"),
				sections: [section("roam-websearch", () => SEARCH_TEXT)],
			}),
		]);
	});
});
