// The auto rename Settings part: non-owners see why they can't configure it, in the reader's language, and the
// owner's part loads its saved model setting.

import assert from "node:assert/strict";
import { it } from "node:test";
import { componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import type { ThingSettingsProps } from "@earendil-works/pi-roam/v1/web";
import { AutoNameSettings } from "../autoname-settings.tsx";
import type { AutoNameSettingsKind } from "../contract.ts";

function part() {
	return <AutoNameSettings {...({ readOnly: false } as ThingSettingsProps<typeof AutoNameSettingsKind>)} />;
}

it("tells non-owners that auto rename settings are owner-only", async () => {
	const page = await componentPage({ as: "editor" });
	page.render(part());
	await page.screen.findByText("Only the Pi's owner can configure auto rename.");
	assert.ok(document.querySelector("[data-autoname-only-owners]") !== null);
});

it("renders the owner-only note in Chinese", async () => {
	const page = await componentPage({ as: "editor" });
	page.setLanguage("zh-Hans");
	page.render(part());
	await page.screen.findByText("只有 Pi 的所有者可以配置自动重命名。");
	assert.ok(document.querySelector("[data-autoname-only-owners]") !== null);
});

it("loads the owner's settings and offers the model picker", async () => {
	const page = await componentPage({ as: "owner" });
	page.render(part());
	await page.loaded();
	await page.screen.findByText("No model is configured for auto rename. Choose one in Pi Settings under Auto rename.");
	assert.ok(document.querySelector("[data-autoname-intro]") !== null);
});
