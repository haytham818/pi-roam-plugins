// The roam-artideck worker facet: the prompt section that tells the model Artideck is available, and the pure
// rewrite that exports the session's Artideck identity on bash commands mentioning Artideck.

import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import {
	owner,
	TEST_MODEL_PROVIDER,
	type TestHarness,
	type TestServer,
	testHarness,
	testServer,
} from "@earendil-works/pi-roam/v1/testing";
import { fauxAssistantMessage, fauxText } from "@earendil-works/pi-roam/v1/worker";
import { withArtideckEnv } from "../own.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

let t: TestServer;
let h: TestHarness;

beforeEach(async () => {
	t = await testServer({ plugins: [ROOT, TEST_MODEL_PROVIDER] }, context);
	await owner(t, context);
	h = await testHarness(t, { plugins: [ROOT] }, context);
});

afterEach(async () => {
	try {
		await h?.close(context);
	} finally {
		await t?.close(context);
	}
});

it("tells the model Artideck is available and how to start", async () => {
	h.respond([fauxAssistantMessage([fauxText("Ready.")])]);
	assert.equal((await h.ask("What can you make?", context)).status, "done");
	const section = h.sections().get("roam-artideck") ?? "";
	assert.match(section, /adeck/);
	assert.match(section, /adeck start/);
	assert.match(section, /adeck check/);
});

it("exports the session's Artideck identity only on commands mentioning Artideck", () => {
	const session = "01a2a23e-dbe0-72e0-b031-f1612323312b";
	const turn = "turn-1";
	assert.equal(withArtideckEnv("ls -la", session, turn), "ls -la");
	assert.equal(withArtideckEnv("git status", session, turn), "git status");

	const started = withArtideckEnv("adeck start --artifact document/x", session, turn);
	assert.equal(
		started,
		`export ARTIDECK_CHAT_ID='${session}' ARTIDECK_TURN_ID='${turn}';\nadeck start --artifact document/x`,
	);
	assert.match(withArtideckEnv("npx artideck start", session, turn), /^export ARTIDECK_CHAT_ID=/);
	assert.match(withArtideckEnv("node app/adeck.cjs start", session, turn), /^export ARTIDECK_CHAT_ID=/);
	assert.match(
		withArtideckEnv("cat .artideck/artifacts/document/x/doc.xml", session, turn),
		/^export ARTIDECK_CHAT_ID=/,
	);

	const already = `export ARTIDECK_CHAT_ID='other';\nadeck start`;
	assert.equal(withArtideckEnv(already, session, turn), already);
	assert.equal(
		withArtideckEnv("adeck start", "odd'id", "t"),
		"export ARTIDECK_CHAT_ID='odd'\\''id' ARTIDECK_TURN_ID='t';\nadeck start",
	);
});
