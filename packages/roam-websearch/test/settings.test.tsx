// The web search Settings part: the provider radio group, the API key field with its Show toggle, Save passing
// the change once, Remove saved key, read-only mode, and the owner-only check.

import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context, epochOf } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns, type StandIn } from "@earendil-works/pi-roam/v1/testing/page";
import type { ThingSettingsProps } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";
import { type SearchSettings, SettingsBoard, type SettingsChange, type WebSearchSettingsKind } from "../contract.ts";
import { type WebSearchSaveState, WebSearchScreen, WebSearchSettings } from "../websearch-settings.tsx";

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
	readOnly = false,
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
			readOnly={readOnly}
			saving={false}
			settings={settings}
		/>,
	);
	return target;
}

it("disables Save until a key is entered, then saves the provider and key once", async () => {
	const saved: SettingsChange[] = [];
	const target = screenWith(saved, settingsOf());
	await target.screen.findByText("Provider: Exa · no API key saved yet");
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
	await target.screen.findByText("Provider: Exa · API key saved in vault");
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
	await target.screen.findByText("Provider: Exa · no API key saved yet");
	const input = document.querySelector<HTMLInputElement>("[data-websearch-key]");
	assert.ok(input !== null);
	await target.user.type(input, "exa-key-123");
	const save = document.querySelector<HTMLButtonElement>("[data-websearch-save]");
	assert.ok(save !== null);
	await waitFor(() => assert.equal(save.disabled, false));
	await target.user.click(save);
	await target.screen.findByText("The vault is locked.");
});

it("offers no changes when the settings part is read only", async () => {
	const saved: SettingsChange[] = [];
	const target = screenWith(saved, settingsOf({ hasKey: true }), undefined, true);
	await target.screen.findByText("Provider: Exa · API key saved in vault");
	assert.equal(document.querySelector("[data-websearch-save]"), null);
	assert.equal(document.querySelector("[data-websearch-remove]"), null);
	const input = document.querySelector<HTMLInputElement>("[data-websearch-key]");
	assert.ok(input !== null);
	assert.equal(input.disabled, true);
});

it("tells non-owners that web search settings are owner-only", async () => {
	page!.render(<WebSearchSettings {...({ readOnly: false } as ThingSettingsProps<typeof WebSearchSettingsKind>)} />);
	await page!.screen.findByText("Only the Pi's owner can configure web search.");
	assert.ok(document.querySelector("[data-websearch-only-owners]") !== null);
});

it("loads web search settings once when the owner opens the settings part", async () => {
	let settingsCalls = 0;
	const board: StandIn = {
		serve: (host) => {
			host.serve(
				SettingsBoard,
				() => ({
					settings: async () => {
						settingsCalls += 1;
						return settingsOf({ hasKey: true });
					},
					update: async () => settingsOf({ hasKey: true }),
				}),
				{ admit: () => constant(allow({})) },
			);
		},
	};
	await page!.close(context);
	page = await pageStandIns(
		{
			as: { person: ids.person("owner"), name: "Owner", owner: true },
			builtIns: ["things"],
			serve: [board],
		},
		context,
	);
	page.render(<WebSearchSettings {...({ readOnly: false } as ThingSettingsProps<typeof WebSearchSettingsKind>)} />);
	await page.screen.findByText("Provider: Exa · API key saved in vault");
	await new Promise((resolve) => setTimeout(resolve, 50));
	assert.equal(settingsCalls, 1);
	assert.deepEqual(page.warnings, []);
});
