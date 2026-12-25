// The roam-artideck server facet: the integration route records waiting and checked artifacts for a session, delivers
// Artideck feedback to the session's agent, rejects bad tokens and bodies, and the owner's settings board reports
// and installs the integration through a stand-in adeck command.

import assert from "node:assert/strict";
import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, until } from "@earendil-works/pi-roam/v1";
import { ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { SessionControl } from "@earendil-works/pi-roam/v1/sessions";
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
import { ArtideckSession, SettingsBoard } from "../contract.ts";
import { INTEGRATION_NAME } from "../integration-template.ts";
import { INTEGRATION_ROUTE } from "../server.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

type Connection = { readonly file: string; readonly url: string; readonly token: string };

let t: TestServer;
let user: PagePerson;
let h: TestHarness;

beforeEach(async () => {
	t = await testServer({ plugins: [ROOT, TEST_MODEL_PROVIDER] }, context);
	user = await owner(t, context);
	h = await testHarness(t, { plugins: [ROOT], settings: "agent thing" }, context);
});

afterEach(async () => {
	try {
		await h?.close(context);
	} finally {
		await t?.close(context);
	}
});

/** Waits for the server's connection file and reads it. */
async function connectionOf(): Promise<Connection> {
	const runtime = (await t.host.registry(ServerRuntime, context)).value;
	const file = join(runtime.stateDir, "artideck-integration.json");
	for (let attempt = 0; attempt < 100; attempt++) {
		try {
			const parsed = JSON.parse(await readFile(file, "utf8")) as { readonly url: unknown; readonly token: unknown };
			if (typeof parsed.url === "string" && typeof parsed.token === "string") {
				return { file, url: parsed.url, token: parsed.token };
			}
		} catch {
			// Not written yet.
		}
		await sleep(25);
	}
	throw new Error("the connection file was never written");
}

/** Posts one event to the integration route. */
async function post(
	connection: Connection,
	event: string,
	payload: Record<string, unknown>,
	token = connection.token,
): Promise<{ readonly status: number; readonly body: Record<string, unknown> }> {
	const response = await fetch(`${connection.url}${INTEGRATION_ROUTE}`, {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({ token, event, payload }),
	});
	return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

/** Something a session's activity has: a payload with the event's common fields. */
function eventPayload(extra: Record<string, unknown>): Record<string, unknown> {
	return {
		artifact: "document/design-notes",
		project: "/tmp/project",
		conversation: h.session,
		context: {},
		...extra,
	};
}

/** Polls `check` until it answers a value other than undefined. */
async function eventually<T>(check: () => Promise<T | undefined>, timeoutMs = 10_000): Promise<T> {
	const deadline = Date.now() + timeoutMs;
	while (true) {
		const value = await check();
		if (value !== undefined) return value;
		if (Date.now() > deadline) throw new Error("timed out waiting for the condition");
		await sleep(50);
	}
}

describe("the integration route", () => {
	it("records checked artifacts and waiting questions live for a session", async () => {
		const connection = await connectionOf();
		const client = await t.client(user, context);
		const view = await client.get(ArtideckSession, { session: h.session }, context);
		try {
			const checked = await post(
				connection,
				"checked",
				eventPayload({
					title: "Notification settings",
					type: "document",
					url: "http://localhost:27319/document/AbCdEfGhIjKlMnOpQrStU",
				}),
			);
			assert.equal(checked.status, 200);
			const artifacts = await until(
				view.artifacts!,
				(rows) => rows.some((row) => row.artifact === "document/design-notes"),
				within("the checked artifact", context),
			);
			const row = artifacts.find((entry) => entry.artifact === "document/design-notes");
			assert.equal(row?.title, "Notification settings");
			assert.equal(row?.type, "document");
			assert.equal(row?.url, "http://localhost:27319/document/AbCdEfGhIjKlMnOpQrStU");
			await until(
				view.libraryUrl!,
				(origin) => origin === "http://localhost:27319",
				within("the library origin", context),
			);

			const waiting = await post(connection, "waiting", eventPayload({ title: "Notification settings", count: 2 }));
			assert.equal(waiting.status, 200);
			assert.deepEqual(waiting.body.state, { session: h.session, artifact: "document/design-notes" });
			const waitingRows = await until(
				view.waiting!,
				(rows) => rows.length === 1 && rows[0]?.count === 2,
				within("the waiting artifact", context),
			);
			assert.equal(waitingRows[0]?.title, "Notification settings");

			const settled = await post(connection, "settled", eventPayload({}));
			assert.equal(settled.status, 200);
			await until(view.waiting!, (rows) => rows.length === 0, within("the settled waiting list", context));
		} finally {
			view.release();
		}
	});

	it("refuses a bad token and a malformed body", async () => {
		const connection = await connectionOf();
		const badToken = await post(connection, "checked", eventPayload({}), "wrong");
		assert.equal(badToken.status, 401);
		const malformed = await fetch(`${connection.url}${INTEGRATION_ROUTE}`, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: "{not json",
		});
		assert.equal(malformed.status, 400);
		const missing = await post(connection, "checked", { artifact: "document/x", conversation: 123 });
		assert.equal(missing.status, 400);
	});

	it("delivers feedback to the session as a plugin message", async () => {
		const connection = await connectionOf();
		const answered = await post(
			connection,
			"feedback",
			eventPayload({ prompt: "Artideck: the person commented on document/design-notes." }),
		);
		assert.equal(answered.status, 200);
		const answer = await eventually(async () =>
			t.host.root(async (root) => {
				const control = await root.get(SessionControl, { session: h.session });
				const response = await control.answer({ entries: 20 }, root);
				return response.answers.find((item) => item.text.includes("ok"));
			}, context),
		);
		assert.equal(answer.author?.kind, "plugin");
		if (answer.author?.kind === "plugin") {
			assert.equal(answer.author.plugin, "roam.artideck");
			assert.equal(answer.author.name, "Artideck");
		}
	});
});

describe("the settings board", () => {
	/** Writes a stand-in adeck command under the test server's home. */
	async function fakeAdeck(): Promise<void> {
		const dir = join(t.home, ".local", "bin");
		await mkdir(dir, { recursive: true });
		const file = join(dir, "adeck");
		await writeFile(
			file,
			`#!/bin/sh
if [ "$1" = "--version" ]; then echo "adeck 2.3.10"; exit 0; fi
if [ "$1" = "integration" ] && [ "$2" = "add" ]; then
  mkdir -p "$HOME/.artideck/server/integrations/${INTEGRATION_NAME}"
  cp "$3/integration.json" "$HOME/.artideck/server/integrations/${INTEGRATION_NAME}/integration.json"
  cp "$3/main.mjs" "$HOME/.artideck/server/integrations/${INTEGRATION_NAME}/main.mjs"
  exit 0
fi
echo "unexpected arguments: $*" >&2
exit 1
`,
		);
		await chmod(file, 0o755);
	}

	it("reports the CLI and integration status and installs the integration", async () => {
		await fakeAdeck();
		const connection = await connectionOf();
		const client = await t.client(user, context);
		const board = await client.get(SettingsBoard, {}, context);
		try {
			const before = await board.status({}, context);
			assert.equal(before.cli.found, true);
			assert.equal(before.cli.version, "adeck 2.3.10");
			assert.equal(before.integration.installed, false);
			assert.equal(before.piUrl, connection.url);

			const installed = await board.installIntegration({}, context);
			assert.equal(installed.kind, "installed");
			if (installed.kind === "installed") {
				assert.equal(installed.status.integration.installed, true);
				assert.equal(installed.status.integration.version, "0.1.0");
			}
			const dir = join(t.home, ".artideck", "server", "integrations", INTEGRATION_NAME);
			const manifest = JSON.parse(await readFile(join(dir, "integration.json"), "utf8")) as {
				readonly name?: unknown;
				readonly conversation?: { readonly id?: unknown };
			};
			assert.equal(manifest.name, INTEGRATION_NAME);
			assert.equal(manifest.conversation?.id, "ARTIDECK_CHAT_ID");
			const main = await readFile(join(dir, "main.mjs"), "utf8");
			assert.ok(main.includes(join(connection.file)), "the command points at this Pi's connection file");
		} finally {
			board.release();
		}
	});

	it("says the CLI is missing and refuses to install without it", async () => {
		const original = process.env.PATH;
		process.env.PATH = join(t.home, "empty-path");
		try {
			const client = await t.client(user, context);
			const board = await client.get(SettingsBoard, {}, context);
			try {
				const status = await board.status({}, context);
				assert.equal(status.cli.found, false);
				const result = await board.installIntegration({}, context);
				assert.equal(result.kind, "failed");
				if (result.kind === "failed") assert.match(result.error, /npx artideck install/);
			} finally {
				board.release();
			}
		} finally {
			process.env.PATH = original;
		}
	});
});
