// The fixture provider's server facet: a fixed `opencode-go` provider whose authorize returns a fixed key.

import { constant, defineFacet } from "@earendil-works/pi-roam/v1";
import {
	DEFAULT_PROMPT_CACHE,
	type ModelInfo,
	type ModelProviderInfo,
	type ModelsRefreshedAt,
} from "@earendil-works/pi-roam/v1/providers";
import { thingServer } from "@earendil-works/pi-roam/v1/server";
import { ModelRows, modelRows } from "@earendil-works/pi-roam/v1/server/providers";
import { FIXTURE_API_KEY, FixtureProvider, fixturePlugin } from "./contract.ts";

const Rows = fixturePlugin.local("rows", { version: 1, params: {}, members: { rows: ModelRows } });

const INFO: ModelProviderInfo = {
	providerType: "opencode-go" as ModelProviderInfo["providerType"],
	providerName: "OpenCode Go",
	method: "api_key",
	status: "signedIn",
	catalog: { kind: "listed" },
};

const NONE: ModelsRefreshedAt = { kind: "none" };

export default defineFacet((host) => {
	host.serve(Rows, (_params, object) => ({
		rows: modelRows(object, constant<ModelInfo[]>([])),
	}));
	thingServer(host, FixtureProvider, {
		implement: ({ self }) => ({
			info: constant(INFO),
			models: self.list("models", self.get(Rows, {}).rows).value,
			modelsRefreshedAt: constant(NONE),
			promptCache: constant(DEFAULT_PROMPT_CACHE),
			authorize: async () => ({ auth: { apiKey: FIXTURE_API_KEY } }),
			signInAgain: async () => {
				throw new Error("fixture: no sign-in");
			},
			refreshModels: async () => {
				throw new Error("fixture: no refresh");
			},
			setPromptCache: async () => DEFAULT_PROMPT_CACHE,
		}),
	});
});
