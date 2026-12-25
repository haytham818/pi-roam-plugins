// The ask Settings part: the owner's switch blocking Pi's built-in ask tool, its saved value on open, saving each
// change once, read-only mode, and the owner-only check.

import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context, epochOf } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns, type StandIn } from "@earendil-works/pi-roam/v1/testing/page";
import type { ThingSettingsProps } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";
import { AskSettings } from "../ask-settings.tsx";
import {
	type AskSettingsKind,
	type AskSettings as AskSettingsValue,
	SettingsBoard,
	type SettingsChange,
} from "../contract.ts";

const NOW = Date.parse("2026-12-22T02:12:00Z");

let page: PageStandIns | undefined;
beforeEach(async () => {
	page = await pageStandIns({ builtIns: ["things"] }, context);
});
afterEach(() => page?.close(context));

function settingsOf(overrides: Partial<AskSettingsValue> = {}): AskSettingsValue {
	return { blockBuiltinAsk: false, updatedAt: epochOf(NOW), ...overrides };
}

/** A settings board stand-in answering `initial` and saving each change as its own value. */
function boardStand(initial: AskSettingsValue, changes: SettingsChange[]): StandIn {
	return {
		serve: (host) => {
			host.serve(
				SettingsBoard,
				() => ({
					settings: async () => initial,
					update: async (change: SettingsChange) => {
						changes.push(change);
						return settingsOf({ blockBuiltinAsk: change.blockBuiltinAsk });
					},
				}),
				{ admit: () => constant(allow({})) },
			);
		},
	};
}

/** A page as the owner with the settings board stand-in. */
async function ownerPage(stand: StandIn, options: { readonly owner?: boolean } = {}): Promise<PageStandIns> {
	await page?.close(context);
	page = await pageStandIns(
		{
			as: { person: ids.person("owner"), name: "Owner", owner: options.owner ?? true },
			builtIns: ["things"],
			serve: [stand],
		},
		context,
	);
	return page;
}

function renderPart(target: PageStandIns, readOnly = false): void {
	target.render(<AskSettings {...({ readOnly } as ThingSettingsProps<typeof AskSettingsKind>)} />);
}

it("shows the saved value and saves each flip of the switch", async () => {
	const changes: SettingsChange[] = [];
	const target = await ownerPage(boardStand(settingsOf({ blockBuiltinAsk: true }), changes));
	renderPart(target);
	const toggle = await target.screen.findByRole("switch", { name: /Block Pi's built-in ask tool/ });
	assert.equal(toggle.getAttribute("aria-checked"), "true");
	await target.user.click(toggle);
	await waitFor(() => assert.equal(changes.length, 1));
	assert.deepEqual(changes[0], { blockBuiltinAsk: false });
	await waitFor(() => assert.equal(toggle.getAttribute("aria-checked"), "false"));
	await target.user.click(toggle);
	await waitFor(() => assert.equal(changes.length, 2));
	assert.deepEqual(changes[1], { blockBuiltinAsk: true });
	await waitFor(() => assert.equal(toggle.getAttribute("aria-checked"), "true"));
});

it("offers no changes when the settings part is read only", async () => {
	const changes: SettingsChange[] = [];
	const target = await ownerPage(boardStand(settingsOf(), changes));
	renderPart(target, true);
	const toggle = await target.screen.findByRole("switch", { name: /Block Pi's built-in ask tool/ });
	assert.equal(toggle.getAttribute("aria-disabled"), "true");
	await target.user.click(toggle);
	await new Promise((resolve) => setTimeout(resolve, 25));
	assert.equal(changes.length, 0);
});

it("tells non-owners that ask settings are owner-only", async () => {
	const target = await ownerPage(boardStand(settingsOf(), []), { owner: false });
	renderPart(target);
	await target.screen.findByText("Only the Pi's owner can configure ask.");
	assert.ok(document.querySelector("[data-ask-only-owners]") !== null);
});

it("loads ask settings once when the owner opens the settings part", async () => {
	let settingsCalls = 0;
	const stand: StandIn = {
		serve: (host) => {
			host.serve(
				SettingsBoard,
				() => ({
					settings: async () => {
						settingsCalls += 1;
						return settingsOf();
					},
					update: async () => settingsOf(),
				}),
				{ admit: () => constant(allow({})) },
			);
		},
	};
	const target = await ownerPage(stand);
	renderPart(target);
	await target.screen.findByRole("switch", { name: /Block Pi's built-in ask tool/ });
	await new Promise((resolve) => setTimeout(resolve, 50));
	assert.equal(settingsCalls, 1);
	assert.deepEqual(target.warnings, []);
});
