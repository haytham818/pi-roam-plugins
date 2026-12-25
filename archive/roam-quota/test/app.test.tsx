// The quota page's presentational screen: usage meters, DeepSeek balance and pricing period,
// and the source editor saving a manual key once.

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context, epochOf } from "@earendil-works/pi-roam/v1";
import type { ProviderId } from "@earendil-works/pi-roam/v1/providers";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import { waitFor } from "@testing-library/dom";
import { type ConnectionChange, type Dashboard, QuotaApp, type Service } from "../contract.ts";
import { deepSeekPricingAt } from "../pricing.ts";
import { type ProviderChoice, type QuotaSaveState, QuotaScreen } from "../quota-app.tsx";
import { QuotaRailEntry } from "../quota-rail-entry.tsx";

const NOW = Date.parse("2026-12-22T02:12:00Z");

function reportOf(): Dashboard {
	return {
		connections: {
			opencodeGo: {
				service: "opencode-go",
				mode: "auto",
				provider: "provider-1" as ProviderId,
				providerName: "OpenCode Go Personal",
				manualKey: false,
				updatedAt: epochOf(NOW),
			},
			deepseek: {
				service: "deepseek",
				mode: "manual",
				provider: null,
				providerName: "",
				manualKey: true,
				updatedAt: epochOf(NOW),
			},
		},
		opencodeGo: {
			kind: "ok",
			usage: {
				rolling: { status: "ok", percent: 30, resetsAt: epochOf(Date.parse("2026-12-22T07:00:00Z")) },
				weekly: { status: "ok", percent: 55.5, resetsAt: epochOf(Date.parse("2026-12-28T00:00:00Z")) },
				monthly: {
					status: "rate-limited",
					percent: 100,
					resetsAt: epochOf(Date.parse("2027-01-01T00:00:00Z")),
				},
			},
			fetchedAt: epochOf(NOW),
		},
		deepseek: {
			kind: "ok",
			balance: {
				isAvailable: true,
				balances: [{ currency: "CNY", total: "110.00", granted: "10.00", toppedUp: "100.00" }],
			},
			fetchedAt: epochOf(NOW),
		},
		pricing: deepSeekPricingAt(NOW),
		generatedAt: epochOf(NOW),
	};
}

const PROVIDERS: Readonly<Record<Service, readonly ProviderChoice[]>> = {
	"opencode-go": [{ provider: "provider-1" as ProviderId, name: "OpenCode Go Personal" }],
	deepseek: [],
};

let page: PageStandIns | undefined;
beforeEach(async () => {
	page = await pageStandIns({ builtIns: ["providers"] }, context);
});
afterEach(() => page?.close(context));

function screenWith(
	saved: ConnectionChange[],
	save: (change: ConnectionChange) => Promise<QuotaSaveState> = async () => ({ ok: true }),
) {
	const target = page!;
	target.render(
		<QuotaScreen
			loadError={undefined}
			onRefresh={() => {}}
			onSave={async (change) => {
				saved.push(change);
				return save(change);
			}}
			providers={PROVIDERS}
			providersStatus="ready"
			refreshing={false}
			report={reportOf()}
		/>,
	);
	return target;
}

describe("the quota screen", () => {
	it("shows OpenCode meters, DeepSeek balance and the current pricing period", async () => {
		const target = screenWith([]);
		await target.screen.findByText("OpenCode Go");
		const back = document.querySelector<HTMLElement>("[data-quota-back]");
		assert.ok(back !== null);
		assert.equal(back.textContent, "Back");
		assert.ok(document.querySelector('[data-provider-mark="opencode-go"]') !== null);
		assert.ok(document.querySelector('[data-provider-mark="deepseek"]') !== null);
		const rolling = document.querySelector('[data-quota-meter="rolling"] [data-quota-percent]');
		assert.equal(rolling?.textContent, "30%");
		assert.equal(document.querySelector('[data-quota-meter="weekly"] [data-quota-percent]')?.textContent, "56%");
		const monthly = document.querySelector('[data-quota-meter="monthly"]');
		assert.equal(monthly?.querySelector("[data-status]")?.textContent, "Rate limited");
		assert.ok(document.body.textContent?.includes("110.00"));
		const pricing = document.querySelector("[data-quota-pricing-period]");
		assert.equal(pricing?.getAttribute("data-quota-pricing-period"), "peak");
		assert.ok(pricing?.textContent?.includes("deepseek-flash"));
		assert.ok(pricing?.textContent?.includes("$0.006"));
	});

	it("saves a manual API key through the source editor and closes it", async () => {
		const saved: ConnectionChange[] = [];
		const target = screenWith(saved);
		await target.screen.findByText("OpenCode Go");
		const edit = document.querySelector<HTMLButtonElement>('[data-quota-edit="opencode-go"]');
		assert.ok(edit !== null);
		await target.user.click(edit);
		await waitFor(() => assert.ok(document.querySelector('[data-quota-editor="opencode-go"]') !== null));
		const manual = document.querySelector('[data-quota-editor="opencode-go"] [data-quota-source="manual"]');
		assert.ok(manual !== null);
		await target.user.click(manual);
		await waitFor(() =>
			assert.ok(document.querySelector('[data-quota-editor="opencode-go"] [data-quota-api-key]') !== null),
		);
		const input = document.querySelector<HTMLInputElement>('[data-quota-editor="opencode-go"] [data-quota-api-key]');
		assert.ok(input !== null);
		await target.user.type(input, "sk-new-key");
		const save = document.querySelector<HTMLButtonElement>('[data-quota-editor="opencode-go"] button[type="submit"]');
		assert.ok(save !== null);
		await target.user.click(save);
		await waitFor(() => assert.equal(saved.length, 1));
		assert.deepEqual(saved[0], { service: "opencode-go", mode: "manual", apiKey: "sk-new-key" });
		await waitFor(() => assert.equal(document.querySelector('[data-quota-editor="opencode-go"]'), null));
	});

	it("keeps an existing manual key when saved blank and allows a Roam provider choice", async () => {
		const saved: ConnectionChange[] = [];
		const target = screenWith(saved);
		await target.screen.findByText("DeepSeek API");
		const edit = document.querySelector<HTMLButtonElement>('[data-quota-edit="deepseek"]');
		assert.ok(edit !== null);
		await target.user.click(edit);
		await waitFor(() => assert.ok(document.querySelector('[data-quota-editor="deepseek"]') !== null));
		const manual = document.querySelector('[data-quota-editor="deepseek"] [data-quota-source="manual"]');
		assert.ok(manual !== null);
		await target.user.click(manual);
		const save = document.querySelector<HTMLButtonElement>('[data-quota-editor="deepseek"] button[type="submit"]');
		assert.ok(save !== null);
		await target.user.click(save);
		await waitFor(() => assert.equal(saved.length, 1));
		assert.deepEqual(saved[0], { service: "deepseek", mode: "manual" });

		const editO = document.querySelector<HTMLButtonElement>('[data-quota-edit="opencode-go"]');
		assert.ok(editO !== null);
		await target.user.click(editO);
		await waitFor(() =>
			assert.ok(document.querySelector('[data-quota-editor="opencode-go"] [data-quota-source="provider"]') !== null),
		);
		const provider = document.querySelector('[data-quota-editor="opencode-go"] [data-quota-source="provider"]');
		assert.ok(provider !== null);
		await target.user.click(provider);
		const saveO = document.querySelector<HTMLButtonElement>(
			'[data-quota-editor="opencode-go"] button[type="submit"]',
		);
		assert.ok(saveO !== null);
		await target.user.click(saveO);
		await waitFor(() => assert.equal(saved.length, 2));
		assert.deepEqual(saved[1], {
			service: "opencode-go",
			mode: "provider",
			provider: "provider-1",
		});
	});

	it("opens the quota app from the coding rail entry", async () => {
		const target = page!;
		target.render(<QuotaRailEntry root={ids.workspace("pi")} />);
		const entry = await target.screen.findByRole("button", { name: "AI Quota" });
		await target.user.click(entry);
		await waitFor(() => assert.ok(target.log.moves.some((move) => move.to.includes(`app=${QuotaApp}`))));
	});

	it("shows an animated skeleton while the dashboard loads", async () => {
		const target = page!;
		target.render(
			<QuotaScreen
				loadError={undefined}
				onRefresh={() => {}}
				onSave={async () => ({ ok: true })}
				providers={PROVIDERS}
				providersStatus="ready"
				refreshing={false}
				report={undefined}
			/>,
		);
		await target.screen.findByText("Loading quota…");
		assert.ok(document.querySelector("[data-quota-loading] [data-quota-spinner]") !== null);
		assert.ok(document.querySelectorAll("[data-quota-loading] [data-loading]").length > 5);
	});
});
