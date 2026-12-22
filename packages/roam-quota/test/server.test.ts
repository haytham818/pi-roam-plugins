// The roam-quota server: owner-only dashboard, manual keys in Pi's vault, keys read from a
// linked Roam provider through ModelProvider.authorize, and cached upstream queries.

import assert from "node:assert/strict";
import { copyFile, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	BACKGROUND_CONTEXT as context,
	PI_WORKSPACE,
	type Reference,
	ThingsList,
	until,
} from "@earendil-works/pi-roam/v1";
import { FileVaultKind } from "@earendil-works/pi-roam/v1/secrets";
import { makeThing, OneThing, Things } from "@earendil-works/pi-roam/v1/server";
import { owner, type PagePerson, type TestServer, testServer, within } from "@earendil-works/pi-roam/v1/testing";
import { QuotaBoard } from "../contract.ts";
import { FIXTURE_API_KEY, FixtureProvider } from "./provider-fixture/contract.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const FIXTURE_SOURCE = fileURLToPath(new URL("./provider-fixture/", import.meta.url));

let server: TestServer;
let user: PagePerson;
let fixtureDir: string;

before(async () => {
	// A test plugin may not live inside the plugin under test: copy the fixture out to its own folder.
	fixtureDir = await mkdtemp(join(tmpdir(), "roam-quota-fixture-"));
	for (const file of ["contract.ts", "server.ts", "README.md"]) {
		await copyFile(join(FIXTURE_SOURCE, file), join(fixtureDir, file));
	}
	await writeFile(
		join(fixtureDir, "plugin.json"),
		JSON.stringify({
			name: "test.quota-provider",
			version: "0.1.0",
			title: "Quota test provider",
			description: "A model provider fixture for roam-quota tests: it returns a fixed API key.",
		}),
	);
	server = await testServer({ plugins: [ROOT, fixtureDir] }, context);
	user = await owner(server, context);
	// The built-in file vault is seeded when its kind registers; a put waits for it.
	await server.host.root(async (root) => {
		const vault = (await root.get(OneThing, { kind: FileVaultKind.name })).thing;
		await until(vault, (id) => id !== "", within("the file vault", context));
	}, context);
});

after(async () => {
	await server?.close(context);
	if (fixtureDir !== undefined) await rm(fixtureDir, { recursive: true, force: true });
});

type FetchRecord = { readonly url: string; readonly auth: string | null };

function jsonResponse(body: unknown): Response {
	return new Response(JSON.stringify(body), {
		status: 200,
		headers: { "content-type": "application/json" },
	});
}

function installFetch(): { readonly calls: FetchRecord[]; readonly restore: () => void } {
	const original = globalThis.fetch;
	const calls: FetchRecord[] = [];
	const stub = async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]): Promise<Response> => {
		const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
		const headers = new Headers(init?.headers);
		calls.push({ url, auth: headers.get("authorization") });
		if (url === "https://opencode.ai/inference/go/v1/usage") {
			return jsonResponse({
				usage: {
					rolling: { status: "ok", percent: 30, resetsAt: "2026-12-22T07:00:00.000Z" },
					weekly: { status: "ok", percent: 55.5, resetsAt: "2026-12-28T00:00:00.000Z" },
					monthly: {
						status: "rate-limited",
						percent: 100,
						resetsAt: "2027-01-01T00:00:00.000Z",
					},
				},
			});
		}
		if (url === "https://api.deepseek.com/user/balance") {
			return jsonResponse({
				is_available: true,
				balance_infos: [
					{
						currency: "CNY",
						total_balance: "110.00",
						granted_balance: "10.00",
						topped_up_balance: "100.00",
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

async function withBoard<T>(fn: (board: Reference<typeof QuotaBoard>) => Promise<T>): Promise<T> {
	const client = await server.client(user, context);
	const board = await client.get(QuotaBoard, {}, context);
	try {
		return await fn(board);
	} finally {
		board.release();
	}
}

it("reports unconfigured services without calling upstream or returning keys", async () => {
	const stub = installFetch();
	try {
		await withBoard(async (board) => {
			const report = await board.dashboard({ refresh: true }, context);
			assert.ok(report.opencodeGo.kind === "not-configured");
			assert.equal(report.opencodeGo.code, "no-provider");
			assert.ok(report.deepseek.kind === "not-configured");
			assert.equal(report.deepseek.code, "no-provider");
			assert.equal(stub.calls.length, 0);
			assert.equal(report.connections.opencodeGo.mode, "auto");
			assert.equal(report.connections.deepseek.mode, "auto");
			assert.equal(report.pricing.prices.length, 2);
		});
	} finally {
		stub.restore();
	}
});

it("stores manual keys in Pi's vault, queries both services and never returns a key", async () => {
	const stub = installFetch();
	try {
		await withBoard(async (board) => {
			const opencode = await board.updateConnection(
				{ service: "opencode-go", mode: "manual", apiKey: "sk-opencode-manual" },
				context,
			);
			assert.equal(opencode.mode, "manual");
			assert.equal(opencode.manualKey, true);
			const deepseek = await board.updateConnection(
				{ service: "deepseek", mode: "manual", apiKey: "sk-deepseek-manual" },
				context,
			);
			assert.equal(deepseek.mode, "manual");
			assert.equal(deepseek.manualKey, true);

			const report = await board.dashboard({ refresh: true }, context);
			const text = JSON.stringify(report);
			assert.ok(!text.includes("sk-opencode-manual"), "the OpenCode key never leaves the server");
			assert.ok(!text.includes("sk-deepseek-manual"), "the DeepSeek key never leaves the server");

			assert.ok(report.opencodeGo.kind === "ok");
			assert.equal(report.opencodeGo.usage.rolling.percent, 30);
			assert.equal(report.opencodeGo.usage.rolling.resetsAt, Date.parse("2026-12-22T07:00:00.000Z"));
			assert.equal(report.opencodeGo.usage.weekly.percent, 55.5);
			assert.equal(report.opencodeGo.usage.monthly.status, "rate-limited");

			assert.ok(report.deepseek.kind === "ok");
			assert.equal(report.deepseek.balance.isAvailable, true);
			assert.deepEqual(report.deepseek.balance.balances, [
				{ currency: "CNY", total: "110.00", granted: "10.00", toppedUp: "100.00" },
			]);

			assert.equal(report.connections.opencodeGo.mode, "manual");
			assert.equal(report.connections.opencodeGo.manualKey, true);
			assert.ok(
				stub.calls.some(
					(call) =>
						call.url === "https://opencode.ai/inference/go/v1/usage" && call.auth === "Bearer sk-opencode-manual",
				),
			);
			assert.ok(
				stub.calls.some(
					(call) =>
						call.url === "https://api.deepseek.com/user/balance" && call.auth === "Bearer sk-deepseek-manual",
				),
			);

			// A non-refresh call within a minute reuses the result.
			const before = stub.calls.length;
			const cached = await board.dashboard({ refresh: false }, context);
			assert.equal(cached.opencodeGo.kind, "ok");
			assert.equal(stub.calls.length, before);

			// Replacing a key invalidates the cache and queries with the new key.
			await board.updateConnection({ service: "opencode-go", mode: "manual", apiKey: "sk-opencode-new" }, context);
			await board.dashboard({ refresh: false }, context);
			assert.ok(
				stub.calls.some(
					(call) =>
						call.url === "https://opencode.ai/inference/go/v1/usage" && call.auth === "Bearer sk-opencode-new",
				),
			);
		});
	} finally {
		stub.restore();
	}
});

it("reads a key from a linked Roam model provider on the server", async () => {
	const provider = await server.host.root(async (root) => {
		const things = await root.get(Things, {});
		const pi = await things.pi({}, root);
		const { thing } = await makeThing(
			things,
			FixtureProvider,
			{
				workspace: pi,
				name: "Fixture OpenCode Go",
				input: {},
				by: { kind: "person", person: user.person },
			},
			root,
		);
		return thing;
	}, context);
	const stub = installFetch();
	try {
		// The same list call the dashboard uses for automatic provider discovery works for the owner.
		const client = await server.client(user, context);
		const listed = await client.get(
			ThingsList,
			{ workspace: PI_WORKSPACE, kind: FixtureProvider.name, from: "here" },
			context,
		);
		try {
			const watch = await listed.list.watch(context);
			try {
				assert.ok(
					watch.value.rows.some((row) => row.thing === provider && row.available),
					"the provider is listed in Global for the owner",
				);
			} finally {
				await watch.stop();
			}
		} finally {
			listed.release();
		}
		await withBoard(async (board) => {
			const view = await board.updateConnection({ service: "opencode-go", mode: "provider", provider }, context);
			assert.equal(view.mode, "provider");
			assert.equal(view.provider, provider);
			assert.equal(view.manualKey, false);

			const report = await board.dashboard({ refresh: true }, context);
			assert.ok(report.opencodeGo.kind === "ok");
			assert.ok(
				stub.calls.some(
					(call) =>
						call.url === "https://opencode.ai/inference/go/v1/usage" && call.auth === `Bearer ${FIXTURE_API_KEY}`,
				),
			);
			assert.ok(!JSON.stringify(report).includes(FIXTURE_API_KEY), "the provider key is never returned");
		});
	} finally {
		stub.restore();
	}
});

it("refuses a manual source without a key and maps upstream failures to data", async () => {
	await withBoard(async (board) => {
		await board.updateConnection({ service: "deepseek", mode: "auto" }, context);
		await assert.rejects(
			board.updateConnection({ service: "deepseek", mode: "manual" }, context),
			"a manual source needs a key the first time",
		);
		await board.updateConnection({ service: "deepseek", mode: "manual", apiKey: "sk-ds-after-reset" }, context);
	});
	const original = globalThis.fetch;
	globalThis.fetch = (async () =>
		new Response(JSON.stringify({ error: { message: "bad key" } }), {
			status: 401,
			headers: { "content-type": "application/json" },
		})) as typeof fetch;
	try {
		await withBoard(async (board) => {
			const report = await board.dashboard({ refresh: true }, context);
			assert.ok(report.opencodeGo.kind === "error");
			assert.equal(report.opencodeGo.code, "auth");
			assert.ok(report.deepseek.kind === "error");
			assert.equal(report.deepseek.code, "auth");
		});
	} finally {
		globalThis.fetch = original;
	}
});
