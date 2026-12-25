// The task list above the composer on a page: the dock's place held by our replacement of `TranscriptDock`, the
// composer's part filling it through the portal with what the session's `Todos` holds (a stand-in served on the
// stand-in server, changed live), and the list drawn: its counts, its marks and its words in the reader's language.

import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import {
	allow,
	constant,
	BACKGROUND_CONTEXT as context,
	defineFacet,
	type SessionId,
	Translations,
} from "@earendil-works/pi-roam/v1";
import { ids, PHONE } from "@earendil-works/pi-roam/v1/testing";
import {
	type PageStandIns,
	pageStandIns,
	type StandInValue,
	standInValue,
} from "@earendil-works/pi-roam/v1/testing/page";
import { componentOf } from "@earendil-works/pi-roam/v1/web";
import { type ComposerButtonProps, TranscriptColumn, TranscriptDock } from "@earendil-works/pi-roam/v1/web/transcript";
import { type TodoItem, Todos } from "../contract.ts";
import { messages } from "../messages.ts";
import { roamTodosPlugin } from "../plugin.ts";
import { TodosDock } from "../todos-dock.tsx";
import { TodoList, TodosConnector } from "../todos-panel.tsx";

const SESSION = ids.session("s1");

let page: PageStandIns | undefined;
let items: StandInValue<TodoItem[]>;

beforeEach(async () => {
	items = standInValue<TodoItem[]>([]);
	page = await pageStandIns(
		{
			builtIns: ["things"],
			// The transcript's tokens this plugin draws in: the column (the dock's own frame) and the dock our replacement
			// takes over.
			components: [
				componentOf(TranscriptColumn, ({ children }) => <div data-test-column="">{children}</div>),
				componentOf(TranscriptDock, TodosDock, { replaces: true }),
			],
			// The plugin's page facet, as `web.tsx` contributes it: its texts, for the reader's language.
			facets: [
				{
					name: roamTodosPlugin.name,
					facet: defineFacet((_host, self) => {
						self.contribute(Translations, messages.translations);
					}),
				},
			],
			// The session's list, served on the stand-in server as `server.ts` serves it: one value the test changes live.
			serve: [
				{
					serve: (host) => {
						host.serve(
							Todos,
							(_params, _principal, _admitted, self) => ({
								items: () => items.watch(self),
								set: async ({ items: next }) => {
									items.set(next);
									return { items: next };
								},
							}),
							{ admit: () => constant(allow({ granted: ["read"] })) },
						);
					},
				},
			],
		},
		context,
	);
});
afterEach(() => page?.close(context));

/** Whether `check` passes, waited for a moment (the page's frames are asynchronous; a poll of timers, not testing-library). */
async function eventually(check: () => void, ms = 2000): Promise<void> {
	const until = Date.now() + ms;
	for (;;) {
		try {
			check();
			return;
		} catch (error) {
			if (Date.now() >= until) throw error;
			await new Promise((resolve) => setTimeout(resolve, 10));
		}
	}
}

/** The composer of `session`: the part the composer places in its `below` slot, and nothing else of it. */
function Part({ session }: { readonly session: SessionId }) {
	const where = { workspace: session, session, conversation: "1" as never };
	const props: ComposerButtonProps = { where, insert: () => {}, focus: () => {} };
	return <TodosConnector {...props} />;
}

const list = (): Element | null => document.querySelector("[data-roam-todos]");

it("shows the session's list above the composer, folded, and opens it on a press, following it live", async () => {
	const target = page!;
	target.render(
		<TranscriptDock>
			<div data-test-composer="">
				<Part session={SESSION} />
			</div>
		</TranscriptDock>,
	);
	// The dock has its place; nothing stands in it before the agent writes a list.
	await eventually(() => assert.ok(document.querySelector("[data-roam-todos-place]") !== null));
	assert.equal(list() === null, true);
	items.set([
		{ text: "Read the code", status: "done" },
		{ text: "Write the fix", status: "in_progress" },
		{ text: "Run the tests", status: "pending" },
	]);
	// Folded: one line naming the item under way and the count, no rows drawn.
	const toggle = (): HTMLButtonElement | null => document.querySelector<HTMLButtonElement>("[data-roam-todos-toggle]");
	await eventually(() => {
		const button = toggle();
		assert.ok(button !== null);
		assert.equal(button.getAttribute("aria-expanded"), "false");
		const text = button.textContent ?? "";
		assert.ok(text.includes("Write the fix"), text);
		assert.ok(text.includes("1/3"), text);
		assert.equal(document.querySelectorAll("[data-roam-todo]").length, 0);
	});
	// The list stands in the dock's place, above the composer's own content.
	const place = document.querySelector("[data-roam-todos-place]");
	const composer = document.querySelector("[data-test-composer]");
	assert.ok(place !== null && composer !== null);
	assert.equal(place.nextElementSibling === composer, true);
	// A press opens the whole list.
	await target.user.click(toggle()!);
	await eventually(() => {
		assert.equal(toggle()?.getAttribute("aria-expanded"), "true");
		assert.equal(document.querySelectorAll("[data-roam-todo]").length, 3);
	});
	const rows = [...document.querySelectorAll("[data-roam-todo]")];
	assert.deepEqual(
		rows.map((row) => [row.getAttribute("data-roam-todo"), row.textContent]),
		[
			["done", "Read the codeDone"],
			["in_progress", "Write the fixIn progress"],
			["pending", "Run the testsNot started"],
		],
	);
	// A later write replaces the list, live.
	items.set([
		{ text: "Read the code", status: "done" },
		{ text: "Write the fix", status: "done" },
		{ text: "Run the tests", status: "done" },
	]);
	await eventually(() => assert.ok(toggle()?.textContent?.includes("3/3"), toggle()?.textContent ?? "no bar"));
	// Folded again, the line says that all are done.
	await target.user.click(toggle()!);
	await eventually(() => {
		const text = toggle()?.textContent ?? "";
		assert.ok(text.includes("All done"), text);
		assert.ok(text.includes("3/3"), text);
	});
	// An empty list takes it away.
	items.set([]);
	await eventually(() => assert.equal(list() === null, true));
});

it("draws the list in the reader's language", async () => {
	const target = page!;
	target.behavior.setLanguage("zh-Hans");
	target.render(
		<TodoList
			items={[
				{ text: "读代码", status: "done" },
				{ text: "写修复", status: "in_progress" },
			]}
		/>,
	);
	// Folded: the item under way and the count, in Chinese too (the texts the test wrote).
	await eventually(() => {
		const text = list()?.textContent ?? "";
		assert.ok(text.includes("写修复"), text);
		assert.ok(text.includes("1/2"), text);
	});
	// Opened: the title and each item's status in the reader's language.
	await target.user.click(document.querySelector<HTMLButtonElement>("[data-roam-todos-toggle]")!);
	await eventually(() => {
		const text = list()?.textContent ?? "";
		assert.ok(text.includes("待办事项"), text);
		assert.ok(text.includes("已完成"), text);
		assert.ok(text.includes("进行中"), text);
	});
});

it("folds to one line on a phone and opens on a press", async () => {
	const target = page!;
	target.behavior.setViewport(PHONE);
	target.render(
		<TranscriptDock>
			<div data-test-composer="">
				<Part session={SESSION} />
			</div>
		</TranscriptDock>,
	);
	items.set([
		{ text: "Read the code", status: "done" },
		{ text: "Write the fix", status: "in_progress" },
		{ text: "Run the tests", status: "pending" },
	]);
	// Folded: one line over the composer, saying the item under way and the count, with no rows drawn.
	const toggle = (): HTMLButtonElement | null => document.querySelector<HTMLButtonElement>("[data-roam-todos-toggle]");
	await eventually(() => {
		const button = toggle();
		assert.ok(button !== null);
		assert.equal(button.getAttribute("aria-expanded"), "false");
		const text = button.textContent ?? "";
		assert.ok(text.includes("Write the fix"), text);
		assert.ok(text.includes("1/3"), text);
		assert.equal(document.querySelectorAll("[data-roam-todo]").length, 0);
	});
	// A press opens the whole list.
	await target.user.click(toggle()!);
	await eventually(() => {
		assert.equal(toggle()?.getAttribute("aria-expanded"), "true");
		assert.equal(document.querySelectorAll("[data-roam-todo]").length, 3);
	});
	// And another folds it back.
	await target.user.click(toggle()!);
	await eventually(() => {
		assert.equal(toggle()?.getAttribute("aria-expanded"), "false");
		assert.equal(document.querySelectorAll("[data-roam-todo]").length, 0);
	});
	// All done: the folded line says so instead of naming an item.
	items.set([
		{ text: "Read the code", status: "done" },
		{ text: "Write the fix", status: "done" },
	]);
	await eventually(() => {
		const text = toggle()?.textContent ?? "";
		assert.ok(text.includes("All done"), text);
		assert.ok(text.includes("2/2"), text);
	});
});
