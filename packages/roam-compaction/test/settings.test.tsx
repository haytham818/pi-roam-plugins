// The compaction Settings part: the owner's fields and saved values, saving the whole form once, invalid amounts
// preventing a save, read-only mode, and the owner-only check.

import assert from "node:assert/strict";
import { it } from "node:test";
import { componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import type { ThingSettingsProps } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";
import { CompactionSettings } from "../compaction-settings.tsx";
import { type CompactionSettingsKind, SettingsBoard } from "../contract.ts";

function part(readOnly = false) {
	return <CompactionSettings {...({ readOnly } as ThingSettingsProps<typeof CompactionSettingsKind>)} />;
}

function calls(page: Awaited<ReturnType<typeof componentPage>>, method: string) {
	return page.calls.log.filter((call) => call.contract === SettingsBoard.name && call.method === method);
}

it("shows the saved thresholds and saves the whole form once", async () => {
	const page = await componentPage({ as: "owner", builtIns: ["things"] });
	page.render(part());
	const reserve = (await page.screen.findByLabelText("Reserve tokens")) as HTMLInputElement;
	await page.loaded();
	assert.equal(reserve.value, "");
	assert.equal(reserve.getAttribute("placeholder"), "Default 16384");
	const toggle = page.screen.getByRole("switch", { name: /Automatic compaction/ });
	assert.equal(toggle.getAttribute("aria-checked"), "true");
	await page.user.type(reserve, "8000");
	await page.user.type(page.screen.getByLabelText("Background margin"), "0");
	await page.user.type(page.screen.getByLabelText("Keep recent tokens"), "12000");
	await page.user.click(toggle);
	await page.user.click(page.screen.getByRole("button", { name: "Save" }));
	await waitFor(() => assert.equal(calls(page, "update").length, 1));
	assert.deepEqual(calls(page, "update")[0]?.args[0], {
		enabled: false,
		reserveTokens: 8000,
		backgroundTokens: 0,
		keepRecentTokens: 12000,
	});
	await page.screen.findByText("Saved.");
});

it("does not save an amount that is not a non-negative whole number", async () => {
	const page = await componentPage({ as: "owner", builtIns: ["things"] });
	page.render(part());
	const reserve = await page.screen.findByLabelText("Reserve tokens");
	await page.loaded();
	await page.user.type(reserve, "1.5");
	const save = page.screen.getByRole("button", { name: "Save" });
	assert.ok((save as HTMLButtonElement).disabled || save.getAttribute("aria-disabled") === "true");
	await page.screen.findByText(/non-negative whole number/);
	assert.equal(calls(page, "update").length, 0);
});

it("offers no changes when the settings part is read only", async () => {
	const page = await componentPage({ as: "owner", builtIns: ["things"] });
	page.render(part(true));
	const reserve = (await page.screen.findByLabelText("Reserve tokens")) as HTMLInputElement;
	await page.loaded();
	assert.equal(reserve.disabled, true);
	assert.equal(page.screen.queryByRole("button", { name: "Save" }), null);
	assert.equal(calls(page, "update").length, 0);
});

it("tells non-owners that compaction settings are owner-only", async () => {
	const page = await componentPage({ as: "editor", builtIns: ["things"] });
	page.render(part());
	await page.screen.findByText("Only the Pi's owner can configure compaction thresholds.");
	assert.ok(document.querySelector("[data-compaction-only-owners]") !== null);
});

it("loads the compaction settings once when the owner opens the settings part", async () => {
	const page = await componentPage({ as: "owner", builtIns: ["things"] });
	page.render(part());
	await page.screen.findByLabelText("Reserve tokens");
	await page.loaded();
	await new Promise((resolve) => setTimeout(resolve, 50));
	assert.equal(calls(page, "settings").length, 1);
});
