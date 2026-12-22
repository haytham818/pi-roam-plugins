// A test model provider that stands in for a real Roam provider and returns a fixed API key.

import { editor, obj, plugin } from "@earendil-works/pi-roam/v1";
import { ModelProvider } from "@earendil-works/pi-roam/v1/providers";

export const fixturePlugin = plugin("test.quota-provider");

export const FixtureProvider = fixturePlugin.thing("provider", {
	implements: ModelProvider,
	version: 1,
	make: { atLeast: editor, for: "people" },
	ticks: {},
	input: obj({}),
});

export const FIXTURE_API_KEY = "provider-key-from-fixture";
