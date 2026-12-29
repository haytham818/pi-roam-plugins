// The saved-secrets Settings part: metadata rows, removal confirmation, loading/empty/error states, and the
// owner-only check.

import assert from "node:assert/strict";
import { it } from "node:test";
import { epochOf } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type ComponentPage, componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import type { ThingSettingsProps } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";
import { type SavedSecret, SecretsBoard, type SecretsSettingsKind } from "../contract.ts";
import { SavedSecretsScreen, SavedSecretsSettings } from "../secrets-settings.tsx";

const NOW = Date.parse("2026-12-22T02:12:00Z");
const ROWS: readonly SavedSecret[] = [
	{
		name: "root_pw",
		scope: "conversation",
		workspace: ids.workspace("s1"),
		location: "Roam Secrets",
		lifetime: "once",
		expiresAt: null,
		createdAt: epochOf(NOW),
	},
	{
		name: "api_key",
		scope: "project",
		workspace: ids.workspace("p1"),
		location: "pi-roam-plugins",
		lifetime: "10m",
		expiresAt: epochOf(NOW + 600_000),
		createdAt: epochOf(NOW),
	},
	{
		name: "deploy_token",
		scope: "global",
		workspace: ids.workspace("pi"),
		location: "",
		lifetime: "forever",
		expiresAt: null,
		createdAt: epochOf(NOW),
	},
];

function screenWith(
	page: ComponentPage,
	overrides: Partial<Parameters<typeof SavedSecretsScreen>[0]> = {},
	removed: SavedSecret[] = [],
) {
	page.render(
		<SavedSecretsScreen
			actionError={undefined}
			error={undefined}
			loading={false}
			onRefresh={() => {}}
			readOnly={false}
			onRemove={async (row) => {
				removed.push(row);
				return true;
			}}
			refreshing={false}
			removing={false}
			rows={ROWS}
			{...overrides}
		/>,
	);
}

it("lists saved secrets with scope, place, lifetime and expiry, and confirms removal", async () => {
	const page = await componentPage({ builtIns: ["things"] });
	const removed: SavedSecret[] = [];
	screenWith(page, {}, removed);
	await page.screen.findByText("root_pw");
	assert.equal(document.querySelector("[data-secrets-count]")?.getAttribute("data-secrets-count"), "3");
	const rows = [...document.querySelectorAll("[data-secret-row]")];
	assert.equal(rows.length, 3);
	assert.match(rows[0]!.textContent ?? "", /This conversation/);
	assert.match(rows[0]!.textContent ?? "", /Roam Secrets/);
	assert.ok((rows[0]!.textContent ?? "").includes("Once used (burn after reading)"));
	assert.equal(rows[0]!.querySelector("[data-secret-row-expiry]")?.getAttribute("data-secret-row-expiry"), "none");
	assert.match(rows[1]!.textContent ?? "", /This project/);
	assert.match(rows[1]!.textContent ?? "", /pi-roam-plugins/);
	assert.equal(
		rows[1]!.querySelector("[data-secret-row-expiry]")?.getAttribute("data-secret-row-expiry"),
		String(NOW + 600_000),
	);
	assert.match(rows[2]!.textContent ?? "", /Global/);
	assert.equal(rows[2]!.querySelector("[data-secret-row-location]"), null);
	assert.equal(
		rows[2]!.querySelector("[data-secret-row-lifetime]")?.getAttribute("data-secret-row-lifetime"),
		"forever",
	);

	const firstRemove = rows[0]!.querySelector<HTMLButtonElement>("[data-secret-remove]");
	assert.ok(firstRemove !== null);
	await page.user.click(firstRemove);
	await waitFor(() => assert.ok(document.querySelector("[data-secret-confirm]") !== null));
	assert.equal(removed.length, 0, "no removal before confirming");
	const cancel = document.querySelector<HTMLButtonElement>("[data-secret-remove-cancel]");
	assert.ok(cancel !== null);
	await page.user.click(cancel);
	await waitFor(() => assert.equal(document.querySelector("[data-secret-confirm]"), null));

	const removeAgain = document.querySelector<HTMLButtonElement>("[data-secret-row] [data-secret-remove]");
	assert.ok(removeAgain !== null);
	await page.user.click(removeAgain);
	await waitFor(() => assert.ok(document.querySelector("[data-secret-remove-confirm]") !== null));
	const confirm = document.querySelector<HTMLButtonElement>("[data-secret-remove-confirm]");
	assert.ok(confirm !== null);
	await page.user.click(confirm);
	await waitFor(() => assert.equal(removed.length, 1));
	assert.equal(removed[0]!.name, "root_pw");
});

it("shows loading, empty and error states with retry", async () => {
	const page = await componentPage({ builtIns: ["things"] });
	screenWith(page, { rows: undefined, loading: true });
	await page.screen.findByText("Loading saved secrets…");
	assert.ok(document.querySelector("[data-secrets-loading]") !== null);

	screenWith(page, { rows: [] });
	await page.screen.findByText("No secrets are saved.");
	assert.ok(document.querySelector("[data-secrets-empty]") !== null);

	let retried = 0;
	screenWith(page, {
		rows: undefined,
		loading: false,
		error: "boom",
		onRefresh: () => {
			retried += 1;
		},
	});
	await page.screen.findByText("boom");
	const retry = document.querySelector<HTMLButtonElement>("[data-secrets-retry]");
	assert.ok(retry !== null);
	await page.user.click(retry);
	await waitFor(() => assert.equal(retried, 1));
});

it("hides removal when the settings part is read only", async () => {
	const page = await componentPage({ builtIns: ["things"] });
	screenWith(page, { readOnly: true });
	await page.screen.findByText("root_pw");
	assert.equal(document.querySelector("[data-secret-remove]"), null);
	assert.ok(document.querySelector("[data-secrets-refresh]") !== null);
});

it("tells non-owners that saved secrets are owner-only", async () => {
	const page = await componentPage({ as: "editor", builtIns: ["things"] });
	page.render(<SavedSecretsSettings {...({ readOnly: false } as ThingSettingsProps<typeof SecretsSettingsKind>)} />);
	await page.screen.findByText("Only the Pi's owner can view and manage saved secrets.");
	assert.ok(document.querySelector("[data-secrets-only-owners]") !== null);
});

it("loads saved secrets once, without reloading when the pending state settles", async () => {
	const page = await componentPage({ as: "owner", builtIns: ["things"] });
	page.render(<SavedSecretsSettings {...({ readOnly: false } as ThingSettingsProps<typeof SecretsSettingsKind>)} />);
	await page.screen.findByText("No secrets are saved.");
	await page.loaded();
	await new Promise((resolve) => setTimeout(resolve, 50));
	const listCalls = page.calls.log.filter((call) => call.contract === SecretsBoard.name && call.method === "list");
	assert.equal(listCalls.length, 1);
});
