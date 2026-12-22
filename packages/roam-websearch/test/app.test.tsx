// The web search settings screen: the provider radio group, the API key field with its Show toggle, Save passing
// the change once, Remove saved key, and the rail entry opening the app.

import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context, epochOf } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import { waitFor } from "@testing-library/dom";
import { type SearchSettings, type SettingsChange, WebSearchApp } from "../contract.ts";
import { type WebSearchSaveState, WebSearchScreen } from "../websearch-app.tsx";
import { WebSearchRailEntry } from "../websearch-rail-entry.tsx";

const NOW = Date.parse("2026-12-22T02:12:00Z");

let page: PageStandIns | undefined;
beforeEach(async () => {
	page = await pageStandIns({ builtIns: ["things"] }, context);
});
afterEach(() => page?.close(context));

function settingsOf(overrides: Partial<SearchSettings> = {}): SearchSettings {
	return { provider: "exa", hasKey: false, updatedAt: epochOf(NOW), ...overrides };
}

function screenWith(
	saved: SettingsChange[],
	settings: SearchSettings,
	save: (change: SettingsChange) => Promise<WebSearchSaveState> = async () => ({ ok: true }),
): PageStandIns {
	const target = page!;
	target.render(
		<WebSearchScreen
			loadError={undefined}
			loading={false}
			onSave={async (change) => {
				saved.push(change);
				return save(change);
			}}
			saving={false}
			settings={settings}
		/>,
	);
	return target;
}

it("disables Save until a key is entered, then saves the provider and key once", async () => {
	const saved: SettingsChange[] = [];
	const target = screenWith(saved, settingsOf());
	await target.screen.findByText("Web search");
	assert.ok(document.body.textContent?.includes("no API key saved yet"));
	const button = document.querySelector<HTMLButtonElement>("[data-websearch-save]");
	assert.ok(button !== null);
	assert.equal(button.disabled, true);
	const input = document.querySelector<HTMLInputElement>("[data-websearch-key]");
	assert.ok(input !== null);
	assert.equal(input.type, "password");
	await target.user.type(input, "exa-key-123");
	const show = document.querySelector<HTMLButtonElement>("[data-websearch-show]");
	assert.ok(show !== null);
	await target.user.click(show);
	await waitFor(() => assert.equal(input.type, "text"));
	await waitFor(() => assert.equal(button.disabled, false));
	await target.user.click(button);
	await waitFor(() => assert.equal(saved.length, 1));
	assert.deepEqual(saved[0], { provider: "exa", apiKey: "exa-key-123" });
	await target.screen.findByText("Saved.");
});

it("saves a provider change keeping the saved key, and removes the key when asked", async () => {
	const saved: SettingsChange[] = [];
	const target = screenWith(saved, settingsOf({ hasKey: true }));
	await target.screen.findByText("Web search");
	assert.ok(document.body.textContent?.includes("API key saved in vault"));
	const input = document.querySelector<HTMLInputElement>("[data-websearch-key]");
	assert.ok(input !== null);
	assert.equal(input.placeholder, "Paste a new key to replace it");
	const tavily = document.querySelector<HTMLElement>('[data-websearch-provider="tavily"]');
	assert.ok(tavily !== null);
	await target.user.click(tavily);
	const save = document.querySelector<HTMLButtonElement>("[data-websearch-save]");
	assert.ok(save !== null);
	await waitFor(() => assert.equal(save.disabled, false));
	await target.user.click(save);
	await waitFor(() => assert.equal(saved.length, 1));
	assert.deepEqual(saved[0], { provider: "tavily" });

	const remove = document.querySelector<HTMLButtonElement>("[data-websearch-remove]");
	assert.ok(remove !== null);
	await target.user.click(remove);
	await waitFor(() => assert.equal(saved.length, 2));
	assert.deepEqual(saved[1], { provider: "tavily", clearKey: true });
});

it("shows the server's refusal in the form", async () => {
	const saved: SettingsChange[] = [];
	const target = screenWith(saved, settingsOf(), async () => ({ ok: false, error: "The vault is locked." }));
	await target.screen.findByText("Web search");
	const input = document.querySelector<HTMLInputElement>("[data-websearch-key]");
	assert.ok(input !== null);
	await target.user.type(input, "exa-key-123");
	const save = document.querySelector<HTMLButtonElement>("[data-websearch-save]");
	assert.ok(save !== null);
	await waitFor(() => assert.equal(save.disabled, false));
	await target.user.click(save);
	await target.screen.findByText("The vault is locked.");
});

it("opens the web search app from the coding rail entry", async () => {
	const target = page!;
	target.render(<WebSearchRailEntry root={ids.workspace("pi")} />);
	const entry = await target.screen.findByRole("button", { name: "Web Search" });
	await target.user.click(entry);
	await waitFor(() => assert.ok(target.log.moves.some((move) => move.to.includes(`app=${WebSearchApp}`))));
});
