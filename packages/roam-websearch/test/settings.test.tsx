// The web search Settings part: the provider radio group, the API key field with its Show toggle, Save passing
// the change once, Remove saved key, read-only mode, and the owner-only check.

import assert from "node:assert/strict";
import { it } from "node:test";
import { epochOf } from "@earendil-works/pi-roam/v1";
import { type ComponentPage, componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import type { ThingSettingsProps } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";
import { type SearchSettings, SettingsBoard, type SettingsChange, type WebSearchSettingsKind } from "../contract.ts";
import { type WebSearchSaveState, WebSearchScreen, WebSearchSettings } from "../websearch-settings.tsx";

const NOW = Date.parse("2026-12-22T02:12:00Z");

function settingsOf(overrides: Partial<SearchSettings> = {}): SearchSettings {
	return { provider: "exa", hasKey: false, updatedAt: epochOf(NOW), ...overrides };
}

function screenWith(
	page: ComponentPage,
	saved: SettingsChange[],
	settings: SearchSettings,
	save: (change: SettingsChange) => Promise<WebSearchSaveState> = async () => ({ ok: true }),
	readOnly = false,
): ComponentPage {
	page.render(
		<WebSearchScreen
			loadError={undefined}
			loading={false}
			onSave={async (change) => {
				saved.push(change);
				return save(change);
			}}
			readOnly={readOnly}
			saving={false}
			settings={settings}
		/>,
	);
	return page;
}

it("disables Save until a key is entered, then saves the provider and key once", async () => {
	const page = await componentPage({ builtIns: ["things"] });
	const saved: SettingsChange[] = [];
	screenWith(page, saved, settingsOf());
	await page.screen.findByText("Provider: Exa · no API key saved yet");
	const button = document.querySelector<HTMLButtonElement>("[data-websearch-save]");
	assert.ok(button !== null);
	assert.equal(button.disabled, true);
	const input = document.querySelector<HTMLInputElement>("[data-websearch-key]");
	assert.ok(input !== null);
	assert.equal(input.type, "password");
	await page.user.type(input, "exa-key-123");
	const show = document.querySelector<HTMLButtonElement>("[data-websearch-show]");
	assert.ok(show !== null);
	await page.user.click(show);
	await waitFor(() => assert.equal(input.type, "text"));
	await waitFor(() => assert.equal(button.disabled, false));
	await page.user.click(button);
	await waitFor(() => assert.equal(saved.length, 1));
	assert.deepEqual(saved[0], { provider: "exa", apiKey: "exa-key-123" });
	await page.screen.findByText("Saved.");
});

it("saves a provider change keeping the saved key, and removes the key when asked", async () => {
	const page = await componentPage({ builtIns: ["things"] });
	const saved: SettingsChange[] = [];
	screenWith(page, saved, settingsOf({ hasKey: true }));
	await page.screen.findByText("Provider: Exa · API key saved in vault");
	const input = document.querySelector<HTMLInputElement>("[data-websearch-key]");
	assert.ok(input !== null);
	assert.equal(input.placeholder, "Paste a new key to replace it");
	const tavily = document.querySelector<HTMLElement>('[data-websearch-provider="tavily"]');
	assert.ok(tavily !== null);
	await page.user.click(tavily);
	const save = document.querySelector<HTMLButtonElement>("[data-websearch-save]");
	assert.ok(save !== null);
	await waitFor(() => assert.equal(save.disabled, false));
	await page.user.click(save);
	await waitFor(() => assert.equal(saved.length, 1));
	assert.deepEqual(saved[0], { provider: "tavily" });

	const remove = document.querySelector<HTMLButtonElement>("[data-websearch-remove]");
	assert.ok(remove !== null);
	await page.user.click(remove);
	await waitFor(() => assert.equal(saved.length, 2));
	assert.deepEqual(saved[1], { provider: "tavily", clearKey: true });
});

it("shows the server's refusal in the form", async () => {
	const page = await componentPage({ builtIns: ["things"] });
	const saved: SettingsChange[] = [];
	screenWith(page, saved, settingsOf(), async () => ({ ok: false, error: "The vault is locked." }));
	await page.screen.findByText("Provider: Exa · no API key saved yet");
	const input = document.querySelector<HTMLInputElement>("[data-websearch-key]");
	assert.ok(input !== null);
	await page.user.type(input, "exa-key-123");
	const save = document.querySelector<HTMLButtonElement>("[data-websearch-save]");
	assert.ok(save !== null);
	await waitFor(() => assert.equal(save.disabled, false));
	await page.user.click(save);
	await page.screen.findByText("The vault is locked.");
});

it("offers no changes when the settings part is read only", async () => {
	const page = await componentPage({ builtIns: ["things"] });
	const saved: SettingsChange[] = [];
	screenWith(page, saved, settingsOf({ hasKey: true }), undefined, true);
	await page.screen.findByText("Provider: Exa · API key saved in vault");
	assert.equal(document.querySelector("[data-websearch-save]"), null);
	assert.equal(document.querySelector("[data-websearch-remove]"), null);
	const input = document.querySelector<HTMLInputElement>("[data-websearch-key]");
	assert.ok(input !== null);
	assert.equal(input.disabled, true);
});

it("tells non-owners that web search settings are owner-only", async () => {
	const page = await componentPage({ as: "editor", builtIns: ["things"] });
	page.render(<WebSearchSettings {...({ readOnly: false } as ThingSettingsProps<typeof WebSearchSettingsKind>)} />);
	await page.screen.findByText("Only the Pi's owner can configure web search.");
	assert.ok(document.querySelector("[data-websearch-only-owners]") !== null);
});

it("loads web search settings once when the owner opens the settings part", async () => {
	const page = await componentPage({ as: "owner", builtIns: ["things"] });
	page.render(<WebSearchSettings {...({ readOnly: false } as ThingSettingsProps<typeof WebSearchSettingsKind>)} />);
	await page.screen.findByText("Provider: Exa · no API key saved yet");
	await page.loaded();
	await new Promise((resolve) => setTimeout(resolve, 50));
	const settingsCalls = page.calls.log.filter(
		(call) => call.contract === SettingsBoard.name && call.method === "settings",
	);
	assert.equal(settingsCalls.length, 1);
});
