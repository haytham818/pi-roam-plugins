// The roam-compaction worker facet: the owner's saved thresholds reach a session's harness through HarnessSettings,
// followed live: Durable's defaults leave a short conversation alone, a tiny blocking threshold compacts before the
// next request, and turning automatic compaction off stops it.

import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, until } from "@earendil-works/pi-roam/v1";
import { conversationId } from "@earendil-works/pi-roam/v1/harness";
import {
	owner,
	type PagePerson,
	ROOT_CONVERSATION,
	TEST_MODEL_PROVIDER,
	type TestHarness,
	type TestServer,
	testHarness,
	testServer,
} from "@earendil-works/pi-roam/v1/testing";
import { fauxAssistantMessage, fauxText } from "@earendil-works/pi-roam/v1/worker";
import { HarnessSettings } from "@earendil-works/pi-roam/v1/worker/harness";
import { type CompactionChange, SettingsBoard } from "../contract.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

let t: TestServer;
let user: PagePerson;
let h: TestHarness | undefined;

beforeEach(async () => {
	t = await testServer({ plugins: [ROOT, TEST_MODEL_PROVIDER] }, context);
	user = await owner(t, context);
});

afterEach(async () => {
	try {
		await h?.close(context);
	} finally {
		await t?.close(context);
	}
});

/** Saves the thresholds as the owner. */
async function configure(change: CompactionChange): Promise<void> {
	const client = await t.client(user, context);
	const board = await client.get(SettingsBoard, {}, context);
	try {
		await board.update(change, context);
	} finally {
		board.release();
	}
}

/** How many compaction summaries the session's main conversation holds. */
async function compactions(): Promise<number> {
	if (h === undefined) return 0;
	const open = await h.harness(context);
	const conversation = await open.durable.conversation(conversationId(ROOT_CONVERSATION), context);
	if (conversation === undefined) return 0;
	const page = await conversation.entries({ order: "ascending" }, 100, undefined, context);
	return page.items.filter((entry) => entry.kind === "pi.compaction").length;
}

it("applies the configured thresholds live, compacts at the blocking threshold, and stops when turned off", async () => {
	h = await testHarness(t, { plugins: [ROOT] }, context);
	h.respond([fauxAssistantMessage([fauxText("First answer.")]), fauxAssistantMessage([fauxText("Second answer.")])]);
	assert.equal((await h.ask("First question.", context)).status, "done");
	assert.equal((await h.ask("Second question.", context)).status, "done");
	assert.equal(await compactions(), 0, "Durable's defaults do not compact this short conversation");

	await configure({ enabled: true, reserveTokens: 200_000, keepRecentTokens: 0, backgroundTokens: 0 });
	const run = await h.host.registry(HarnessSettings, context);
	await until(run, (settings) => settings.compaction?.reserveTokens === 200_000, context);

	h.respond([
		fauxAssistantMessage([fauxText("## Goal\nContinue the conversation.")]),
		fauxAssistantMessage([fauxText("Third answer.")]),
	]);
	assert.equal((await h.ask("Third question.", context)).status, "done");
	assert.equal(await compactions(), 1, "the tiny blocking threshold compacts before the third request");

	await configure({ enabled: false, reserveTokens: 200_000, keepRecentTokens: 0, backgroundTokens: 0 });
	await until(run, (settings) => settings.compaction?.enabled === false, context);
	h.respond([fauxAssistantMessage([fauxText("Fourth answer.")])]);
	assert.equal((await h.ask("Fourth question.", context)).status, "done");
	assert.equal(await compactions(), 1, "automatic compaction off leaves the context alone");
});
