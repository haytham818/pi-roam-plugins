// The ask Settings part: the owner's switch blocking Pi's built-in ask tool, its saved value on open, saving each
// change once, read-only mode, and the owner-only check.

import assert from "node:assert/strict";
import { it } from "node:test";
import { componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import type { ThingSettingsProps } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";
import { AskSettings } from "../ask-settings.tsx";
import { type AskSettingsKind, SettingsBoard } from "../contract.ts";

function part(readOnly = false) {
	return <AskSettings {...({ readOnly } as ThingSettingsProps<typeof AskSettingsKind>)} />;
}

function calls(page: Awaited<ReturnType<typeof componentPage>>, method: string) {
	return page.calls.log.filter((call) => call.contract === SettingsBoard.name && call.method === method);
}

it("shows the saved value and saves each flip of the switch", async () => {
	const page = await componentPage({ as: "owner", builtIns: ["things"] });
	page.render(part());
	const toggle = await page.screen.findByRole("switch", { name: /Block Pi's built-in ask tool/ });
	await page.loaded();
	assert.equal(toggle.getAttribute("aria-checked"), "false");
	await page.user.click(toggle);
	await waitFor(() => assert.equal(toggle.getAttribute("aria-checked"), "true"));
	assert.equal(calls(page, "update").length, 1);
	assert.deepEqual(calls(page, "update")[0]?.args[0], { blockBuiltinAsk: true });
	await page.user.click(toggle);
	await waitFor(() => assert.equal(toggle.getAttribute("aria-checked"), "false"));
	assert.equal(calls(page, "update").length, 2);
	assert.deepEqual(calls(page, "update")[1]?.args[0], { blockBuiltinAsk: false });
});

it("offers no changes when the settings part is read only", async () => {
	const page = await componentPage({ as: "owner", builtIns: ["things"] });
	page.render(part(true));
	const toggle = await page.screen.findByRole("switch", { name: /Block Pi's built-in ask tool/ });
	await page.loaded();
	assert.equal(toggle.getAttribute("aria-disabled"), "true");
	assert.equal(calls(page, "update").length, 0);
});

it("tells non-owners that ask settings are owner-only", async () => {
	const page = await componentPage({ as: "editor", builtIns: ["things"] });
	page.render(part());
	await page.screen.findByText("Only the Pi's owner can configure ask.");
	assert.ok(document.querySelector("[data-ask-only-owners]") !== null);
});

it("loads ask settings once when the owner opens the settings part", async () => {
	const page = await componentPage({ as: "owner", builtIns: ["things"] });
	page.render(part());
	await page.screen.findByRole("switch", { name: /Block Pi's built-in ask tool/ });
	await page.loaded();
	await new Promise((resolve) => setTimeout(resolve, 50));
	assert.equal(calls(page, "settings").length, 1);
});
