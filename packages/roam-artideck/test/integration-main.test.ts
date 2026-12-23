// The generated Artideck integration command (main.mjs): it posts events to Pi Roam, prints the route's state for
// Artideck, and maps a missing connection or a busy Pi Roam to exit 75 and other failures to exit 1.

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { integrationMain, integrationManifest } from "../integration-template.ts";

/** Starts a local server answering posted events through `answer`. */
async function serve(
	answer: (body: Record<string, unknown>, res: ServerResponse) => void,
): Promise<{ readonly url: string; readonly seen: Record<string, unknown>[]; close(): Promise<void> }> {
	const seen: Record<string, unknown>[] = [];
	const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
		let raw = "";
		for await (const chunk of req) raw += chunk;
		const body = JSON.parse(raw) as Record<string, unknown>;
		seen.push(body);
		answer(body, res);
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	const address = server.address();
	if (address === null || typeof address === "string") throw new Error("no port");
	return {
		url: `http://127.0.0.1:${address.port}`,
		seen,
		close: () => new Promise<void>((resolve) => server.close(() => resolve())),
	};
}

/** Runs a generated main.mjs with `event` and `input`. */
async function runMain(
	dir: string,
	event: string,
	input: unknown,
): Promise<{ readonly code: number | null; readonly stdout: string; readonly stderr: string }> {
	return await new Promise((resolve, reject) => {
		const child = spawn(process.execPath, [join(dir, "main.mjs"), event], {
			cwd: dir,
			stdio: ["pipe", "pipe", "pipe"],
		});
		let stdout = "";
		let stderr = "";
		child.stdout.on("data", (chunk: Buffer) => {
			stdout += chunk.toString("utf8");
		});
		child.stderr.on("data", (chunk: Buffer) => {
			stderr += chunk.toString("utf8");
		});
		child.on("error", reject);
		child.on("close", (code) => resolve({ code, stdout, stderr }));
		child.stdin.end(JSON.stringify(input));
	});
}

it("prints the manifest Artideck reads", () => {
	const manifest = JSON.parse(integrationManifest()) as {
		readonly manifest?: unknown;
		readonly name?: unknown;
		readonly command?: unknown;
		readonly conversation?: { readonly id?: unknown; readonly turn?: unknown; readonly envPrefix?: unknown };
	};
	assert.equal(manifest.manifest, 1);
	assert.equal(manifest.name, "pi-roam");
	assert.deepEqual(manifest.command, ["node", "main.mjs"]);
	assert.equal(manifest.conversation?.id, "ARTIDECK_CHAT_ID");
	assert.equal(manifest.conversation?.turn, "ARTIDECK_TURN_ID");
	assert.equal(manifest.conversation?.envPrefix, "ARTIDECK_");
});

it("posts events to Pi Roam and prints the state the route answers", async () => {
	const dir = await mkdtemp(join(tmpdir(), "roam-artideck-main-"));
	const server = await serve((_body, res) => {
		res.writeHead(200, { "content-type": "application/json" });
		res.end(JSON.stringify({ ok: true, state: { session: "s1", artifact: "document/x" } }));
	});
	try {
		const connectionFile = join(dir, "connection.json");
		await writeFile(connectionFile, JSON.stringify({ url: server.url, token: "secret-token" }));
		await writeFile(join(dir, "main.mjs"), integrationMain(connectionFile));
		const payload = { artifact: "document/x", conversation: "s1", context: {}, prompt: "hi" };
		const result = await runMain(dir, "waiting", payload);
		assert.equal(result.code, 0);
		assert.deepEqual(JSON.parse(result.stdout), { session: "s1", artifact: "document/x" });
		assert.equal(server.seen.length, 1);
		assert.equal(server.seen[0]?.token, "secret-token");
		assert.equal(server.seen[0]?.event, "waiting");
		assert.deepEqual(server.seen[0]?.payload, payload);
	} finally {
		await server.close();
		await rm(dir, { recursive: true, force: true });
	}
});

it("exits 75 when Pi Roam is busy and 1 on a refusal, and ignores another app's event", async () => {
	const dir = await mkdtemp(join(tmpdir(), "roam-artideck-main-"));
	let mode: "busy" | "refuse" = "busy";
	const server = await serve((_body, res) => {
		if (mode === "busy") {
			res.writeHead(409, { "content-type": "application/json" });
			res.end(JSON.stringify({ ok: false, error: "worker busy" }));
		} else {
			res.writeHead(422, { "content-type": "application/json" });
			res.end(JSON.stringify({ ok: false, error: "session is gone" }));
		}
	});
	try {
		const connectionFile = join(dir, "connection.json");
		await writeFile(connectionFile, JSON.stringify({ url: server.url, token: "t" }));
		await writeFile(join(dir, "main.mjs"), integrationMain(connectionFile));
		const busy = await runMain(dir, "feedback", { conversation: "s1", prompt: "hi" });
		assert.equal(busy.code, 75);
		assert.match(busy.stderr, /worker busy/);

		mode = "refuse";
		const refused = await runMain(dir, "feedback", { conversation: "s1", prompt: "hi" });
		assert.equal(refused.code, 1);
		assert.match(refused.stderr, /session is gone/);

		const before = server.seen.length;
		const foreign = await runMain(dir, "feedback", { prompt: "no conversation" });
		assert.equal(foreign.code, 0);
		assert.equal(server.seen.length, before);
	} finally {
		await server.close();
		await rm(dir, { recursive: true, force: true });
	}
});

it("exits 75 when the connection file is not there yet", async () => {
	const dir = await mkdtemp(join(tmpdir(), "roam-artideck-main-"));
	try {
		await writeFile(join(dir, "main.mjs"), integrationMain(join(dir, "missing.json")));
		const result = await runMain(dir, "feedback", { conversation: "s1", prompt: "hi" });
		assert.equal(result.code, 75);
		assert.match(result.stderr, /connection/);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});
