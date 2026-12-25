// The auto rename Settings part: non-owners see why they can't configure it, in the reader's language, and the
// owner's part loads its saved model setting.

import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context, defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import type { ThingSettingsProps } from "@earendil-works/pi-roam/v1/web";
import { AutoNameSettings } from "../autoname-settings.tsx";
import { type AutoNameSettingsKind, SettingsBoard } from "../contract.ts";
import { messages } from "../messages.ts";
import { roamAutoNamePlugin } from "../plugin.ts";

let page: PageStandIns | undefined;

beforeEach(async () => {
	page = await pageStandIns(
		{
			builtIns: ["things"],
			facets: [
				{
					name: roamAutoNamePlugin.name,
					facet: defineFacet((_host, self) => {
						self.contribute(Translations, messages.translations);
					}),
				},
			],
		},
		context,
	);
});
afterEach(() => page?.close(context));

it("tells non-owners that auto rename settings are owner-only", async () => {
	page!.render(<AutoNameSettings {...({ readOnly: false } as ThingSettingsProps<typeof AutoNameSettingsKind>)} />);
	await page!.screen.findByText("Only the Pi's owner can configure auto rename.");
	assert.ok(document.querySelector("[data-autoname-only-owners]") !== null);
});

it("renders the owner-only note in Chinese", async () => {
	page!.behavior.setLanguage("zh-Hans");
	page!.render(<AutoNameSettings {...({ readOnly: false } as ThingSettingsProps<typeof AutoNameSettingsKind>)} />);
	await page!.screen.findByText("只有 Pi 的所有者可以配置自动重命名。");
	assert.ok(document.querySelector("[data-autoname-only-owners]") !== null);
});

it("loads the owner's settings and offers the model picker", async () => {
	await page!.close(context);
	page = await pageStandIns(
		{
			as: { person: ids.person("owner"), name: "Owner", owner: true },
			builtIns: ["things"],
			serve: [
				{
					serve: (host) => {
						host.serve(
							SettingsBoard,
							() => ({
								settings: async () => ({ model: null, updatedAt: 0 as never }),
								update: async ({ model }) => ({ model, updatedAt: 0 as never }),
							}),
							{ admit: () => constant(allow({})) },
						);
					},
				},
			],
			facets: [
				{
					name: roamAutoNamePlugin.name,
					facet: defineFacet((_host, self) => {
						self.contribute(Translations, messages.translations);
					}),
				},
			],
		},
		context,
	);
	page.render(<AutoNameSettings {...({ readOnly: false } as ThingSettingsProps<typeof AutoNameSettingsKind>)} />);
	await page.screen.findByText("No model is configured for auto rename. Choose one in Pi Settings under Auto rename.");
	assert.ok(document.querySelector("[data-autoname-intro]") !== null);
});
