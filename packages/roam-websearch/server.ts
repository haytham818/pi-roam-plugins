// The roam-websearch server facet: the owner-only settings page object (`SettingsBoard`) that keeps the API key in
// Pi's vault, the session worker's `WebSearch` request that reads the key only for one search and queries Exa or
// Tavily from the server, and the vaulted key's hidden kind.

import {
	type Admission,
	type AdmitSelf,
	allow,
	type Ctx,
	constant,
	defineFacet,
	deny,
	epochNow,
	epochOf,
	invalid,
	type PiRoamPrincipal,
	type SessionId,
	type ThingId,
	type Watchable,
} from "@earendil-works/pi-roam/v1";
import { switchesValue } from "@earendil-works/pi-roam/v1/harness";
import { admitOwner, makeThing, ServerRuntime, Things, thingServer } from "@earendil-works/pi-roam/v1/server";
import { serveToolSwitches } from "@earendil-works/pi-roam/v1/server/harness";
import { Secrets, withSecret } from "@earendil-works/pi-roam/v1/server/secrets";
import {
	DEFAULT_SEARCH_COUNT,
	SEARCH_SWITCHES,
	type SearchAnswer,
	SearchKind,
	type SearchProvider,
	type SearchSettings,
	SettingsBoard,
	WebSearch,
	WebSearchSettingsKind,
} from "./contract.ts";
import { messages } from "./messages.ts";
import { SETTINGS_KEY, SearchKeyKind, SettingsDoc, type StoredSettings, WebSearchStore } from "./own.server.ts";
import { roamWebSearchPlugin } from "./plugin.ts";
import { describeSearchError, fetchExaSearch, fetchTavilySearch, PROVIDER_LABEL, requestSignal } from "./services.ts";

/** The provider a Pi searches with until the owner chooses one. */
const DEFAULT_PROVIDER: SearchProvider = "exa";

/** The session's own worker; anybody else is denied. */
const WORKER: Admission<Record<never, never>> = allow({});
const NOT_WORKER = deny("roam-websearch: only this session's worker searches here");

function admitWorker(
	{ session }: { readonly session: SessionId },
	principal: PiRoamPrincipal,
	_self: AdmitSelf,
): Watchable<Admission<object>> {
	return constant(principal.kind === "worker" && principal.session === session ? WORKER : NOT_WORKER);
}

/** The saved settings as the page sees them: never the API key. */
function settingsView(stored: StoredSettings | null): SearchSettings {
	return {
		provider: stored?.provider ?? DEFAULT_PROVIDER,
		hasKey: stored !== null && stored.keyThing !== null && stored.keyToken !== null,
		updatedAt: stored?.updatedAt ?? epochOf(0),
	};
}

/** The web search tools' switches, a value per thing (`switchesValue`). */
const SearchSwitches = roamWebSearchPlugin.thingValue(SearchKind, "switches", switchesValue(SEARCH_SWITCHES));

export default defineFacet((host) => {
	serveToolSwitches(host, SearchKind, SEARCH_SWITCHES, SearchSwitches);
	thingServer(host, SearchKeyKind, {
		implement: () => ({}),
	});
	thingServer(host, WebSearchSettingsKind, {
		implement: () => ({}),
	});

	host.serve(WebSearchStore, (_params, self) => {
		const entries = self.document(SettingsDoc);
		return {
			getSettings: async (_args, ctx) => (await entries.get(SETTINGS_KEY, ctx))?.settings ?? null,
			setSettings: async ({ settings }, ctx) => {
				await entries.change(
					SETTINGS_KEY,
					(draft) => {
						draft.settings = settings;
					},
					ctx,
				);
				return null;
			},
		};
	});

	host.serve(
		SettingsBoard,
		(_params, _principal, _admitted, self) => {
			const store = self.get(WebSearchStore, {});
			const runtime = self.registry(ServerRuntime);

			const dropVaulted = async (thing: ThingId, token: string, ctx: Ctx<PiRoamPrincipal>): Promise<void> => {
				await runtime.value.host.root(async (server) => {
					const secrets = await server.get(Secrets, {});
					const things = await server.get(Things, {});
					await secrets.remove({ thing, token }, server).catch(() => {});
					await things.remove({ thing }, server).catch(() => {});
				}, ctx);
			};

			return {
				settings: async (_args, ctx) => settingsView(await store.getSettings({}, ctx)),

				update: async ({ provider, apiKey, clearKey }, ctx) => {
					const previous = await store.getSettings({}, ctx);
					const now = epochNow();
					const next: StoredSettings = {
						provider,
						keyThing: previous?.keyThing ?? null,
						keyToken: previous?.keyToken ?? null,
						updatedAt: now,
					};
					let created: { readonly thing: ThingId; readonly token: string } | undefined;
					if (apiKey !== undefined) {
						const value = apiKey.trim();
						if (value.length === 0) {
							throw invalid("args", "roam-websearch: the API key is empty", {
								message: messages.message("enterKey"),
							});
						}
						created = await runtime.value.host.root(async (server) => {
							const things = await server.get(Things, {});
							const secrets = await server.get(Secrets, {});
							const pi = await things.pi({}, server);
							const { thing } = await makeThing(
								things,
								SearchKeyKind,
								{
									workspace: pi,
									name: `Web search key (${PROVIDER_LABEL[provider]})`,
									input: {},
									by: { kind: "plugin", plugin: roamWebSearchPlugin.name },
								},
								server,
							);
							const bytes = new TextEncoder().encode(value);
							let token: string;
							try {
								token = await secrets.put({ thing, value: bytes }, server);
							} finally {
								bytes.fill(0);
							}
							return { thing, token };
						}, ctx);
						next.keyThing = created.thing;
						next.keyToken = created.token;
					} else if (clearKey === true) {
						next.keyThing = null;
						next.keyToken = null;
					}

					try {
						await store.setSettings({ settings: next }, ctx);
					} catch (error) {
						if (created !== undefined) {
							await dropVaulted(created.thing, created.token, ctx).catch(() => {});
						}
						throw error;
					}

					if (
						previous !== null &&
						previous.keyThing !== null &&
						previous.keyToken !== null &&
						(created !== undefined || clearKey === true)
					) {
						await dropVaulted(previous.keyThing, previous.keyToken, ctx).catch(() => {});
					}
					return settingsView(next);
				},
			};
		},
		{ admit: admitOwner, untraced: true },
	);

	host.serve(
		WebSearch,
		(_params, _principal, _admitted, self) => {
			const store = self.get(WebSearchStore, {});
			const runtime = self.registry(ServerRuntime);

			return {
				search: async ({ query, count }, ctx): Promise<SearchAnswer> => {
					const text = query.trim();
					if (text.length === 0) throw invalid("args", "roam-websearch: the query is empty");
					const stored = await store.getSettings({}, ctx);
					if (stored === null || stored.keyThing === null || stored.keyToken === null) {
						throw new Error(
							"roam-websearch: no API key is saved yet. Ask the Pi's owner to save an Exa or Tavily API key in Pi Settings under Web search.",
						);
					}
					const { provider } = stored;
					const thing = stored.keyThing;
					const token = stored.keyToken;
					const key = await runtime.value.host.root(async (server) => {
						const secrets = await server.get(Secrets, {});
						let value: string;
						try {
							value = await withSecret(
								secrets,
								{ thing, token },
								(bytes) => new TextDecoder().decode(bytes),
								server,
							);
						} catch {
							throw new Error(
								"roam-websearch: the saved API key could not be unlocked. Ask the Pi's owner to save it again in Pi Settings under Web search.",
							);
						}
						if (value.length === 0) {
							throw new Error(
								"roam-websearch: the saved API key is empty. Ask the Pi's owner to save it again in Pi Settings under Web search.",
							);
						}
						return value;
					}, ctx);
					const limit = count ?? DEFAULT_SEARCH_COUNT;
					const signal = requestSignal(ctx.abortSignal);
					try {
						const results =
							provider === "exa"
								? await fetchExaSearch(key, text, limit, signal)
								: await fetchTavilySearch(key, text, limit, signal);
						return { provider, query: text, results };
					} catch (error) {
						throw new Error(`roam-websearch: ${describeSearchError(provider, error)}`);
					}
				},
			};
		},
		{ admit: admitWorker, untraced: true },
	);
});
