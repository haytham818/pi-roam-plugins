// The roam-websearch server: the owner saves the provider and its API key in Pi's vault, the session's worker
// searches through the server (the key stays there), Exa and Tavily requests map to results, and failures name the
// provider without leaking the key. One server serves all cases; each case makes its own settings changes in order.

import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, type Reference, until } from "@earendil-works/pi-roam/v1";
import { FileVaultKind } from "@earendil-works/pi-roam/v1/secrets";
import { OneThing } from "@earendil-works/pi-roam/v1/server";
import {
	ids,
	owner,
	type PagePerson,
	person,
	type TestServer,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import {
	type SearchAnswer,
	SearchKind,
	type SearchSettings,
	SettingsBoard,
	WebSearch,
	WebSearchSettingsKind,
} from "../contract.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

let server: TestServer;
let user: PagePerson;

before(async () => {
	server = await testServer({ plugins: [ROOT] }, context);
	user = await owner(server, context);
	// The built-in file vault is seeded when its kind registers; a put waits for it.
	await server.host.root(async (root) => {
		const vault = (await root.get(OneThing, { kind: FileVaultKind.name })).thing;
		await until(vault, (id) => id !== "", within("the file vault", context));
	}, context);
});

after(() => server?.close(context));

type FetchRecord = {
	readonly url: string;
	readonly method: string;
	readonly headers: Headers;
	readonly body: unknown;
};

function jsonResponse(body: unknown, status = 200): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "content-type": "application/json" },
	});
}

function installFetch(): { readonly calls: FetchRecord[]; readonly restore: () => void } {
	const original = globalThis.fetch;
	const calls: FetchRecord[] = [];
	const stub = async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]): Promise<Response> => {
		const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
		const headers = new Headers(init?.headers);
		const body: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
		calls.push({ url, method: init?.method ?? "GET", headers, body });
		if (url === "https://api.exa.ai/search") {
			return jsonResponse({
				results: [
					{
						title: "Exa result",
						url: "https://example.com/exa",
						publishedDate: "2026-12-01T00:00:00.000Z",
						text: "A snippet from Exa about the query.",
					},
					{
						title: "",
						url: "https://example.com/no-title",
						summary: "A summary.",
						highlights: ["ignored"],
					},
				],
			});
		}
		if (url === "https://api.tavily.com/search") {
			return jsonResponse({
				results: [
					{
						title: "Tavily result",
						url: "https://example.com/tavily",
						content: "A snippet from Tavily.",
						published_date: "2026-11-20",
					},
				],
			});
		}
		return new Response("not found", { status: 404 });
	};
	globalThis.fetch = stub as typeof fetch;
	return {
		calls,
		restore: () => {
			globalThis.fetch = original;
		},
	};
}

async function withBoard<T>(fn: (board: Reference<typeof SettingsBoard>) => Promise<T>): Promise<T> {
	const client = await server.client(user, context);
	const board = await client.get(SettingsBoard, {}, context);
	try {
		return await fn(board);
	} finally {
		board.release();
	}
}

/** Searches as a session's worker (`s1`) through the server's `WebSearch` object. */
async function workerSearch(query: string, count?: number): Promise<SearchAnswer> {
	const session = ids.session("s1");
	const worker = await server.client({ kind: "worker", session }, context);
	const search = await worker.get(WebSearch, { session }, context);
	try {
		return await search.search(count === undefined ? { query } : { query, count }, context);
	} finally {
		search.release();
	}
}

it("seeds the Web search settings entry in Pi", async () => {
	await server.host.root(async (root) => {
		const settings = (await root.get(OneThing, { kind: WebSearchSettingsKind.name })).thing;
		await until(settings, (id) => id !== "", within("the web search settings thing", context));
	}, context);
});

it("seeds the Web search tools switch in Pi", async () => {
	await server.host.root(async (root) => {
		const tools = (await root.get(OneThing, { kind: SearchKind.name })).thing;
		await until(tools, (id) => id !== "", within("the web search tools thing", context));
	}, context);
});

it("starts with Exa and no key, and refuses a search until the owner saves one", async () => {
	await withBoard(async (board) => {
		const settings = await board.settings({}, context);
		assert.equal(settings.provider, "exa");
		assert.equal(settings.hasKey, false);
	});
	await assert.rejects(workerSearch("pi roam"), /no API key is saved/);
});

it("saves an Exa key in the vault, searches with Exa and keeps the key on the server", async () => {
	const stub = installFetch();
	try {
		let saved: SearchSettings | undefined;
		await withBoard(async (board) => {
			saved = await board.update({ provider: "exa", apiKey: "exa-secret-key" }, context);
		});
		assert.equal(saved?.provider, "exa");
		assert.equal(saved?.hasKey, true);
		assert.ok(!JSON.stringify(saved).includes("exa-secret-key"));

		const answer = await workerSearch("pi roam plugins", 2);
		assert.equal(answer.provider, "exa");
		assert.equal(answer.query, "pi roam plugins");
		assert.deepEqual(answer.results, [
			{
				title: "Exa result",
				url: "https://example.com/exa",
				snippet: "A snippet from Exa about the query.",
				published: "2026-12-01T00:00:00.000Z",
			},
			{
				title: "https://example.com/no-title",
				url: "https://example.com/no-title",
				snippet: "A summary.",
				published: null,
			},
		]);
		assert.ok(!JSON.stringify(answer).includes("exa-secret-key"), "the key never reaches the worker");

		const call = stub.calls.find((item) => item.url === "https://api.exa.ai/search");
		assert.ok(call !== undefined);
		assert.equal(call.method, "POST");
		assert.equal(call.headers.get("x-api-key"), "exa-secret-key");
		assert.deepEqual(call.body, {
			query: "pi roam plugins",
			numResults: 2,
			contents: { text: { maxCharacters: 600 } },
		});
	} finally {
		stub.restore();
	}
});

it("switches to Tavily with a new key and uses the default count", async () => {
	const stub = installFetch();
	try {
		let saved: SearchSettings | undefined;
		await withBoard(async (board) => {
			saved = await board.update({ provider: "tavily", apiKey: "tvly-secret-key" }, context);
		});
		assert.equal(saved?.provider, "tavily");
		assert.equal(saved?.hasKey, true);

		const answer = await workerSearch("exa alternative");
		assert.equal(answer.provider, "tavily");
		assert.deepEqual(answer.results, [
			{
				title: "Tavily result",
				url: "https://example.com/tavily",
				snippet: "A snippet from Tavily.",
				published: "2026-11-20",
			},
		]);
		const call = stub.calls.find((item) => item.url === "https://api.tavily.com/search");
		assert.ok(call !== undefined);
		assert.equal(call.headers.get("authorization"), "Bearer tvly-secret-key");
		assert.deepEqual(call.body, {
			query: "exa alternative",
			max_results: 5,
			search_depth: "basic",
			include_answer: false,
		});
	} finally {
		stub.restore();
	}
});

it("says the provider rejected the key or could not be reached without echoing the key", async () => {
	const original = globalThis.fetch;
	try {
		globalThis.fetch = (async () => new Response("unauthorized", { status: 401 })) as typeof fetch;
		await withBoard(async (board) => {
			await board.update({ provider: "exa", apiKey: "exa-bad-key" }, context);
		});
		await assert.rejects(workerSearch("pi"), (error: unknown) => {
			const message = error instanceof Error ? error.message : String(error);
			assert.match(message, /Exa rejected the API key/);
			assert.match(message, /Pi Settings under Web search/);
			assert.ok(!message.includes("exa-bad-key"));
			return true;
		});

		globalThis.fetch = (async () => {
			throw new TypeError("fetch failed");
		}) as typeof fetch;
		await assert.rejects(workerSearch("pi"), /Exa could not be reached/);
	} finally {
		globalThis.fetch = original;
	}
});

it("refuses an empty key and removes the saved key when cleared", async () => {
	await withBoard(async (board) => {
		await assert.rejects(board.update({ provider: "exa", apiKey: "   " }, context), /API key is empty/);
		const cleared = await board.update({ provider: "exa", clearKey: true }, context);
		assert.equal(cleared.hasKey, false);
	});
	await assert.rejects(workerSearch("pi"), /no API key is saved/);
});

it("refuses settings to anyone but the owner", async () => {
	const bob = await person(server, { name: "Bob" }, context);
	const client = await server.client(bob, context);
	await assert.rejects(async () => {
		const board = await client.get(SettingsBoard, {}, context);
		try {
			await board.settings({}, context);
		} finally {
			board.release();
		}
	});
});
