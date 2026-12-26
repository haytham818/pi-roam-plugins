// The roam-autoname server/worker behavior: the owner's settings object, the automatic naming on the first person
// message, and the manual regenerate request the rail menu calls.

import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, type Reference, uuidv7, Workspace } from "@earendil-works/pi-roam/v1";
import type { ProviderId } from "@earendil-works/pi-roam/v1/providers";
import { Things } from "@earendil-works/pi-roam/v1/server";
import {
	builtInPlugin,
	ids,
	owner,
	type PagePerson,
	TEST_MODEL_PROVIDER,
	type TestHarness,
	type TestServer,
	testHarness,
	testModelProvider,
	testServer,
} from "@earendil-works/pi-roam/v1/testing";
import { fauxAssistantMessage, fauxText } from "@earendil-works/pi-roam/v1/worker";
import { AutoName, AutoNameWorker, type ModelChoiceOrNull, SettingsBoard } from "../contract.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

let t: TestServer;
let h: TestHarness;
let user: PagePerson;
let autoProvider: ProviderId;
let manualProvider: ProviderId;

beforeEach(async () => {
	t = await testServer({ plugins: [ROOT, TEST_MODEL_PROVIDER] }, context);
	user = await owner(t, context);
	const pi = await t.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
	autoProvider = await testModelProvider(t, { workspace: pi, by: user, script: ["Auto title"] }, context);
	manualProvider = await testModelProvider(t, { workspace: pi, by: user, script: ["Manual title"] }, context);
	h = await testHarness(t, { plugins: [ROOT, builtInPlugin("providers"), TEST_MODEL_PROVIDER] }, context);
});

afterEach(async () => {
	try {
		await h?.close(context);
	} finally {
		await t?.close(context);
	}
});

/** Sets the plugin's configured model as the owner. */
async function configure(model: ModelChoiceOrNull): Promise<void> {
	const client = await t.client(user, context);
	const board = await client.get(SettingsBoard, {}, context);
	try {
		await board.update({ model }, context);
	} finally {
		board.release();
	}
}

/** A session's current name, read as the server. */
async function sessionName(): Promise<string> {
	return t.host.root(async (ctx) => {
		const ref = await ctx.get(Workspace, { workspace: h.session as never });
		try {
			return ref.info.value.name;
		} finally {
			ref.release();
		}
	}, context);
}

/** Waits until the session's name is `expected`. */
async function named(expected: string): Promise<void> {
	const deadline = Date.now() + 10_000;
	let name = "";
	while (Date.now() < deadline) {
		name = await sessionName();
		if (name === expected) return;
		await new Promise((resolve) => setTimeout(resolve, 25));
	}
	assert.equal(name, expected);
}

it("seeds the settings thing and saves the owner's model choice", async () => {
	const client = await t.client(user, context);
	const board = await client.get(SettingsBoard, {}, context);
	try {
		const before = await board.settings({}, context);
		assert.equal(before.model, null);
		const saved = await board.update(
			{ model: { provider: autoProvider, model: ids.model("faux-1"), thinking: "off" } },
			context,
		);
		assert.deepEqual(saved.model, {
			provider: autoProvider,
			model: ids.model("faux-1"),
			thinking: "off",
		});
	} finally {
		board.release();
	}
});

it("names a session when its first input is from a person", async () => {
	await configure({ provider: autoProvider, model: ids.model("faux-1"), thinking: "off" });
	h.respond([fauxAssistantMessage([fauxText("Done.")])]);
	assert.equal((await h.ask("Please fix the login bug in the app.", context)).status, "done");
	await named("Auto title");
});

it("does not name a session whose first input is not from a person, nor a later person input", async () => {
	await configure({ provider: autoProvider, model: ids.model("faux-1"), thinking: "off" });
	const before = await sessionName();
	const open = await h.harness(context);
	h.respond([fauxAssistantMessage([fauxText("Done.")])]);
	const author = { kind: "agent", session: ids.session("coordinator"), name: "Coordinator" } as const;
	const id = await open.submit(
		undefined,
		{ text: "Start this thread with a brief.", requestId: uuidv7(), author },
		context,
	);
	assert.equal((await (await open.durable.submission(id, context))!.wait(context)).status, "done");
	assert.equal(await sessionName(), before);

	// A person speaking later must not trigger naming either: the first input already said no.
	h.respond([fauxAssistantMessage([fauxText("Done.")]), fauxAssistantMessage([fauxText("Auto title")])]);
	assert.equal((await h.ask("Please fix the login bug in the app.", context)).status, "done");
	const deadline = Date.now() + 750;
	while (Date.now() < deadline) {
		assert.equal(await sessionName(), before);
		await new Promise((resolve) => setTimeout(resolve, 50));
	}
});

it("regenerates the name when Auto rename is requested", async () => {
	h.respond([fauxAssistantMessage([fauxText("Done.")])]);
	assert.equal((await h.ask("Please fix the login bug in the app.", context)).status, "done");
	await configure({ provider: manualProvider, model: ids.model("faux-1"), thinking: "off" });
	const answer = await h.host.root(
		async (ctx) => {
			const worker: Reference<typeof AutoNameWorker> = await ctx.get(AutoNameWorker, { session: h.session });
			try {
				return await worker.regenerate({}, ctx);
			} finally {
				worker.release();
			}
		},
		context,
		{ principal: { kind: "server" } },
	);
	assert.equal(answer.name, "Manual title");
	await named("Manual title");
});

it("refuses a manual rename when no model is configured", async () => {
	h.respond([fauxAssistantMessage([fauxText("Done.")])]);
	assert.equal((await h.ask("Say hello.", context)).status, "done");
	const client = await t.client(user, context);
	const auto = await client.get(AutoName, { session: h.session }, context);
	try {
		await assert.rejects(auto.regenerate({}, context), /no model is configured/i);
	} finally {
		auto.release();
	}
});
