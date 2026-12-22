// The search tool on a session's worker with the test model: the model calls `roam__websearch__search__search` from
// a code-mode script, the worker asks the server, the server queries the provider with the vaulted key, and the
// script gets the results back; a script before a key is saved fails with the fix.

import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, until } from "@earendil-works/pi-roam/v1";
import { FileVaultKind } from "@earendil-works/pi-roam/v1/secrets";
import { OneThing } from "@earendil-works/pi-roam/v1/server";
import {
	owner,
	type PagePerson,
	TEST_MODEL_PROVIDER,
	type TestHarness,
	type TestServer,
	testHarness,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { fauxAssistantMessage, fauxText, fauxToolCall } from "@earendil-works/pi-roam/v1/worker";
import { SettingsBoard } from "../contract.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

let t: TestServer;
let h: TestHarness;
let user: PagePerson;

beforeEach(async () => {
	t = await testServer({ plugins: [ROOT, TEST_MODEL_PROVIDER] }, context);
	user = await owner(t, context);
	await t.host.root(async (root) => {
		const vault = (await root.get(OneThing, { kind: FileVaultKind.name })).thing;
		await until(vault, (id) => id !== "", within("the file vault", context));
	}, context);
	h = await testHarness(t, { plugins: [ROOT] }, context);
});

afterEach(async () => {
	try {
		await h?.close(context);
	} finally {
		await t?.close(context);
	}
});

it("searches the web from a code-mode script through the server", async () => {
	const client = await t.client(user, context);
	const board = await client.get(SettingsBoard, {}, context);
	try {
		await board.update({ provider: "tavily", apiKey: "tvly-test-key" }, context);
	} finally {
		board.release();
	}

	const original = globalThis.fetch;
	const calls: { readonly url: string; readonly auth: string | null }[] = [];
	globalThis.fetch = (async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
		const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
		calls.push({ url, auth: new Headers(init?.headers).get("authorization") });
		return new Response(
			JSON.stringify({
				results: [
					{
						title: "Pi Roam",
						url: "https://pi.dev/roam",
						content: "A personal Pi.",
						published_date: "2026-12-20",
					},
				],
			}),
			{ status: 200, headers: { "content-type": "application/json" } },
		);
	}) as typeof fetch;
	try {
		h.respond([
			fauxAssistantMessage(
				[
					fauxToolCall("codemode", {
						code: 'return await tools.roam__websearch__search__search({ query: "pi roam", count: 3 });',
					}),
				],
				{ stopReason: "toolUse" },
			),
			fauxAssistantMessage([fauxText("Found.")]),
		]);
		assert.equal((await h.ask("Search the web.", context)).status, "done");
		const results = h.results();
		assert.equal(results.length, 1);
		assert.equal(results[0]?.isError, false);
		const text = results[0]?.text ?? "";
		assert.ok(text.includes("https://pi.dev/roam"), text);
		assert.ok(text.includes("tavily"), text);
		assert.ok(!text.includes("tvly-test-key"), "the key never reaches the model");
		assert.ok(
			calls.some((call) => call.url === "https://api.tavily.com/search" && call.auth === "Bearer tvly-test-key"),
		);
		const sections = h.sections();
		assert.match(sections.get("codemode") ?? "", /roam__websearch__search/);
		assert.match(sections.get("roam-websearch") ?? "", /roam__websearch__search__search/);
	} finally {
		globalThis.fetch = original;
	}
});

it("tells the model to ask the person to save a key when none is saved", async () => {
	h.respond([
		fauxAssistantMessage(
			[
				fauxToolCall("codemode", {
					code: 'return await tools.roam__websearch__search__search({ query: "pi roam" });',
				}),
			],
			{ stopReason: "toolUse" },
		),
		fauxAssistantMessage([fauxText("No key.")]),
	]);
	assert.equal((await h.ask("Search the web.", context)).status, "done");
	const text = h.results()[0]?.text ?? "";
	assert.match(text, /no API key is saved/);
	assert.match(text, /Pi Settings under Web search/);
});
