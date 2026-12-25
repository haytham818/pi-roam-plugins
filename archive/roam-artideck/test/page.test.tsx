// The roam-artideck page pieces: the settings screen and Settings part, the session header link and the Artideck
// pane's lists.

import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context, epochOf } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns, type StandIn } from "@earendil-works/pi-roam/v1/testing/page";
import type { ThingSettingsProps } from "@earendil-works/pi-roam/v1/web";
import { ArtideckLibraryScreen } from "../artideck-library.tsx";
import { ArtideckPaneContent } from "../artideck-pane.tsx";
import { ArtideckHeaderLink } from "../artideck-session-header.tsx";
import { ArtideckScreen, ArtideckSettings, type InstallState } from "../artideck-settings.tsx";
import {
	type ArtideckArtifact,
	type ArtideckSettingsKind,
	type ArtideckStatus,
	type ArtideckWaiting,
	SettingsBoard,
} from "../contract.ts";

const NOW = Date.parse("2026-12-23T09:00:00Z");

let page: PageStandIns | undefined;

beforeEach(async () => {
	page = await pageStandIns({ builtIns: ["things"] }, context);
});

afterEach(async () => {
	await page?.close(context);
	page = undefined;
});

function statusOf(overrides: Partial<ArtideckStatus> = {}): ArtideckStatus {
	return {
		cli: { found: true, path: "/home/me/.local/bin/adeck", version: "adeck 2.3.10" },
		integration: { installed: false, path: "", version: "" },
		piUrl: "http://127.0.0.1:8799",
		libraryUrl: "http://localhost:27319",
		...overrides,
	};
}

function waitingOf(overrides: Partial<ArtideckWaiting> = {}): ArtideckWaiting {
	return { artifact: "document/design-notes", title: "Design notes", count: 2, since: epochOf(NOW), ...overrides };
}

function artifactOf(overrides: Partial<ArtideckArtifact> = {}): ArtideckArtifact {
	return {
		artifact: "document/design-notes",
		title: "Design notes",
		type: "document",
		url: "http://localhost:27319/document/AbCdEfGhIjKlMnOpQrStU",
		checkedAt: epochOf(NOW),
		...overrides,
	};
}

function linkPath(element: HTMLAnchorElement | HTMLIFrameElement): string {
	const url = new URL(element.getAttribute("href") ?? element.getAttribute("src") ?? "", document.baseURI);
	return `${url.pathname}${url.search}`;
}

it("shows the install hint and disables install when the CLI is missing", async () => {
	const target = page!;
	const status = statusOf({ cli: { found: false, path: "", version: "" } });
	target.render(
		<ArtideckScreen
			installState={{ kind: "idle" }}
			installing={false}
			loadError={undefined}
			loading={false}
			onInstall={() => {}}
			readOnly={false}
			status={status}
		/>,
	);
	await target.screen.findByText("Not found on PATH");
	await target.screen.findByText("npx artideck install --mode artifacts --harness agents --yes");
	const button = document.querySelector<HTMLButtonElement>("[data-roam-artideck-install]");
	assert.ok(button !== null);
	assert.equal(button.disabled, true);
	assert.ok(document.querySelector("[data-roam-artideck-install-hint]") !== null);
});

it("installs from the settings screen and shows the result", async () => {
	const target = page!;
	let installs = 0;
	const state = { value: { kind: "idle" } as InstallState };
	const status = statusOf();
	const install = () => {
		installs += 1;
		state.value = { kind: "installed" };
	};
	const view = () => (
		<ArtideckScreen
			installState={state.value}
			installing={false}
			loadError={undefined}
			loading={false}
			onInstall={install}
			readOnly={false}
			status={status}
		/>
	);
	target.render(view());
	await target.screen.findByText("Installed: adeck 2.3.10");
	const button = document.querySelector<HTMLButtonElement>("[data-roam-artideck-install]");
	assert.ok(button !== null);
	assert.equal(button.disabled, false);
	assert.equal(button.textContent?.includes("Install integration"), true);
	await target.user.click(button);
	assert.equal(installs, 1);
	// A failed attempt's error is shown below the button.
	target.render(
		<ArtideckScreen
			installState={{ kind: "failed", error: "adeck answered exit 1" }}
			installing={false}
			loadError={undefined}
			loading={false}
			onInstall={() => {}}
			readOnly={false}
			status={status}
		/>,
	);
	await target.screen.findByText("adeck answered exit 1");
});

it("offers no install control when the settings part is read only", async () => {
	const target = page!;
	target.render(
		<ArtideckScreen
			installState={{ kind: "idle" }}
			installing={false}
			loadError={undefined}
			loading={false}
			onInstall={() => {}}
			readOnly={true}
			status={statusOf({ integration: { installed: true, path: "/x", version: "0.1.0" } })}
		/>,
	);
	await target.screen.findByText("Installed: 0.1.0");
	assert.equal(document.querySelector("[data-roam-artideck-install]"), null);
});

it("draws the session header's waiting link and its latest artifact link", async () => {
	const target = page!;
	const waiting = [waitingOf(), waitingOf({ artifact: "document/plan", title: "Plan" })];
	target.render(<ArtideckHeaderLink artifacts={[artifactOf()]} waiting={waiting} />);
	await target.screen.findByText("Artideck: 2 waiting for your answer");
	const link = document.querySelector<HTMLAnchorElement>('[data-roam-artideck-header="waiting"]');
	assert.ok(link !== null);
	assert.equal(link.textContent, "Artideck: 2 waiting for your answer");
	assert.equal(linkPath(link), "/embed/document/design-notes?panel");

	target.render(<ArtideckHeaderLink artifacts={[artifactOf()]} waiting={[]} />);
	await target.screen.findByText("Artideck: Design notes");
	const latest = document.querySelector<HTMLAnchorElement>('[data-roam-artideck-header="checked"]');
	assert.ok(latest !== null);
	assert.equal(latest.textContent, "Artideck: Design notes");
	assert.equal(linkPath(latest), "/embed/document/AbCdEfGhIjKlMnOpQrStU?panel");

	target.render(<ArtideckHeaderLink artifacts={[]} waiting={[]} />);
	await new Promise((resolve) => setTimeout(resolve, 50));
	assert.equal(document.querySelector("[data-roam-artideck-header]"), null);
});

it("lists waiting and recent artifacts in the Artideck pane", async () => {
	const target = page!;
	target.render(
		<ArtideckPaneContent
			artifacts={[
				artifactOf(),
				artifactOf({
					artifact: "slides/launch",
					title: "Launch deck",
					type: "slides",
					url: "http://localhost:27319/slides/AbCdEfGhIjKlMnOpQrStV",
				}),
			]}
			waiting={[waitingOf()]}
		/>,
	);
	await target.screen.findByText("Design notes · 2");
	const frame = document.querySelector<HTMLIFrameElement>('[data-roam-artideck-frame="document/design-notes"]');
	assert.ok(frame !== null);
	assert.equal(linkPath(frame), "/embed/document/AbCdEfGhIjKlMnOpQrStU?panel");
	const slidesTab = document.querySelector<HTMLButtonElement>('[data-roam-artideck-tab="slides/launch"]');
	assert.ok(slidesTab !== null);
	await target.user.click(slidesTab);
	await new Promise((resolve) => setTimeout(resolve, 50));
	const slidesFrame = document.querySelector<HTMLIFrameElement>('[data-roam-artideck-frame="slides/launch"]');
	assert.ok(slidesFrame !== null);
	assert.equal(linkPath(slidesFrame), "/embed/slides/AbCdEfGhIjKlMnOpQrStV?panel");

	target.render(<ArtideckPaneContent artifacts={[]} waiting={[]} />);
	await new Promise((resolve) => setTimeout(resolve, 50));
	assert.equal(document.querySelector("[data-roam-artideck-frame]"), null);
	await target.screen.findByText("No Artideck artifacts in this session yet.");
});

it("shows the Artideck library iframe once signed in, and loading or failed states otherwise", async () => {
	const target = page!;
	target.render(<ArtideckLibraryScreen auth="loading" />);
	await target.screen.findByText("Checking Artideck…");
	assert.equal(document.querySelector("[data-roam-artideck-library-frame]"), null);

	target.render(<ArtideckLibraryScreen auth="failed" />);
	await target.screen.findByText("Couldn't sign the Artideck panel in. Reload the page or sign in again.");
	assert.equal(document.querySelector("[data-roam-artideck-library-frame]"), null);

	target.render(<ArtideckLibraryScreen auth="ready" />);
	await new Promise((resolve) => setTimeout(resolve, 50));
	const frame = document.querySelector<HTMLIFrameElement>("[data-roam-artideck-library-frame]");
	assert.ok(frame !== null);
	assert.equal(frame.getAttribute("src"), "/index.html");
});

it("tells non-owners that Artideck settings are owner-only", async () => {
	page!.render(<ArtideckSettings {...({ readOnly: false } as ThingSettingsProps<typeof ArtideckSettingsKind>)} />);
	await page!.screen.findByText("Only the Pi's owner can configure Artideck.");
	assert.ok(document.querySelector("[data-roam-artideck-only-owners]") !== null);
});

it("loads the status once and installs the integration from the owner's Settings part", async () => {
	const missing = statusOf();
	const installed = statusOf({ integration: { installed: true, path: "/x", version: "0.1.0" } });
	let statusCalls = 0;
	let installCalls = 0;
	const board: StandIn = {
		serve: (host) => {
			host.serve(
				SettingsBoard,
				() => ({
					status: async () => {
						statusCalls += 1;
						return missing;
					},
					installIntegration: async () => {
						installCalls += 1;
						return { kind: "installed" as const, status: installed };
					},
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
	page.render(<ArtideckSettings {...({ readOnly: false } as ThingSettingsProps<typeof ArtideckSettingsKind>)} />);
	await page.screen.findByText("Installed: adeck 2.3.10");
	assert.equal(statusCalls, 1);
	const button = document.querySelector<HTMLButtonElement>("[data-roam-artideck-install]");
	assert.ok(button !== null);
	await page.user.click(button);
	await page.screen.findByText("Integration installed.");
	assert.equal(installCalls, 1);
	await page.screen.findByText("Installed: 0.1.0");
	assert.deepEqual(page.warnings, []);
});
