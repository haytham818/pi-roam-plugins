// The task list on a session's worker with the test model: the model writes the list from a code-mode script with
// `roam__todos__todo__write`, the session's worker keeps it, and a person let in on the session reads it live through
// `Todos`; a later write replaces the list whole, an empty list takes it away, and a list over the limit is refused.

import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, until } from "@earendil-works/pi-roam/v1";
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
import { MAX_TODOS, type TodoItem, Todos } from "../contract.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

let t: TestServer;
let h: TestHarness;
let user: PagePerson;

beforeEach(async () => {
	t = await testServer({ plugins: [ROOT, TEST_MODEL_PROVIDER] }, context);
	user = await owner(t, context);
	h = await testHarness(t, { plugins: [ROOT] }, context);
});

afterEach(async () => {
	try {
		await h?.close(context);
	} finally {
		await t?.close(context);
	}
});

/** A code-mode script calling the todo tool with `items`. */
function writeCode(items: readonly TodoItem[]): string {
	return `return await tools.roam__todos__todo__write(${JSON.stringify({ items })});`;
}

/** Answers the next request with a call of that script, then with words. */
function script(code: string, said: string): void {
	h.respond([
		fauxAssistantMessage([fauxToolCall("codemode", { code })], { stopReason: "toolUse" }),
		fauxAssistantMessage([fauxText(said)]),
	]);
}

it("keeps the list the agent writes and shows it to a person in the session", async () => {
	const items: TodoItem[] = [
		{ text: "Read the code", status: "done" },
		{ text: "Write the fix", status: "in_progress" },
		{ text: "Run the tests", status: "pending" },
	];
	script(writeCode(items), "On it.");
	assert.equal((await h.ask("Fix the tests.", context)).status, "done");
	const results = h.results();
	assert.equal(results.length, 1);
	assert.equal(results[0]?.isError, false);
	assert.match(results[0]?.text ?? "", /Write the fix/);
	const sections = h.sections();
	assert.match(sections.get("codemode") ?? "", /roam__todos__todo/);
	assert.match(sections.get("roam-todos") ?? "", /roam__todos__todo__write/);

	// A person in the session reads the list, and follows the next write live.
	const client = await t.client(user, context);
	const todos = await client.get(Todos, { session: h.session }, context);
	try {
		const list = todos.items!;
		assert.deepEqual(await until(list, (now) => now.length === 3, within("the list", context)), items);
		const next: TodoItem[] = items.map((item) => ({ ...item, status: "done" }));
		script(writeCode(next), "Done.");
		assert.equal((await h.ask("Go on.", context)).status, "done");
		const after = await until(
			list,
			(now) => now.every((item) => item.status === "done"),
			within("the finished list", context),
		);
		assert.deepEqual(after, next);
	} finally {
		todos.release();
	}
});

it("takes the list away when it is written empty, and refuses a list over the limit", async () => {
	script(writeCode([{ text: "One", status: "pending" }]), "Listed.");
	assert.equal((await h.ask("Make a list.", context)).status, "done");
	const client = await t.client(user, context);
	const todos = await client.get(Todos, { session: h.session }, context);
	try {
		const list = todos.items!;
		await until(list, (now) => now.length === 1, within("the list", context));
		script(writeCode([]), "Cleared.");
		assert.equal((await h.ask("Clear it.", context)).status, "done");
		await until(list, (now) => now.length === 0, within("the cleared list", context));
		// Over the limit: the call is refused and the list stands as it was.
		const tooMany: TodoItem[] = Array.from({ length: MAX_TODOS + 1 }, (_, at) => ({
			text: `Task ${at + 1}`,
			status: "pending",
		}));
		script(writeCode(tooMany), "Too many.");
		assert.equal((await h.ask("Too many.", context)).status, "done");
		const refused = h.results().at(-1);
		assert.equal(refused?.isError, true);
		assert.match(refused?.text ?? "", /at most 50 items/);
		assert.equal(list.value.length, 0);
	} finally {
		todos.release();
	}
});
