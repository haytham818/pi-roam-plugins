// The roam-things server board: owner-only admission, refusing an entry whose plugin is installed, and removing a
// fixed entry left behind after its plugin goes (with its rows and caches updated).

import assert from "node:assert/strict";
import { after, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, type KindName, type ThingId, until } from "@earendil-works/pi-roam/v1";
import { callerKey, OneThing, Things } from "@earendil-works/pi-roam/v1/server";
import { owner, person, type TestServer, testServer, thingsStore, within } from "@earendil-works/pi-roam/v1/testing";
import { RoamThingsBoard } from "../contract.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const LEFTOVER = fileURLToPath(new URL("../../../test-fixtures/leftover/", import.meta.url));
const LEFTOVER_KIND = "test.leftover.settings" as KindName;

const servers: TestServer[] = [];
after(async () => {
	for (const server of servers) await server.close(context).catch(() => {});
});

/** Starts a test server and tracks it so the file always closes it. */
async function start(plugins: readonly string[], dataDir?: string): Promise<TestServer> {
	const server = await testServer({ plugins: [...plugins], ...(dataDir === undefined ? {} : { dataDir }) }, context);
	servers.push(server);
	return server;
}

/** The id of the fixture plugin's seeded entry, once the seed exists. */
async function leftoverSeed(server: TestServer): Promise<ThingId> {
	let id = "";
	await server.host.root(async (root) => {
		const one = await root.get(OneThing, { kind: LEFTOVER_KIND });
		await until(one.thing, (value) => value !== "", within("the leftover seed", context));
		id = one.thing.value;
	}, context);
	return id as ThingId;
}

it("admits only the owner and refuses an entry whose plugin is installed", async () => {
	const server = await start([ROOT, LEFTOVER]);
	const seed = await leftoverSeed(server);
	const store = await thingsStore(server.host, context);
	assert.equal((await store.placeOf(seed, context))?.workspace, store.pi, "the seeded entry lives in Pi");

	const boss = await owner(server, context);
	const client = await server.client(boss, context);
	const board = await client.get(RoamThingsBoard, {}, context);
	try {
		await assert.rejects(board.remove({ thing: seed }, context));
		await assert.rejects(board.rename({ thing: seed, name: "Nope" }, context));
		assert.equal((await store.thing(seed, context))?.name, "Leftover entry");
	} finally {
		board.release();
	}

	const other = await person(server, { name: "Ann", in: [store.pi], role: "admin" }, context);
	const outsider = await server.client(other, context);
	await assert.rejects(outsider.get(RoamThingsBoard, {}, context));
	outsider.close(context);
	assert.deepEqual(server.errors, []);
});

it("renames and removes an entry left behind after its plugin goes", async () => {
	const first = await start([ROOT, LEFTOVER]);
	const dataDir = first.dataDir;
	const seed = await leftoverSeed(first);
	await first.stop(context);

	const server = await start([ROOT], dataDir);
	const store = await thingsStore(server.host, context);
	assert.equal((await store.thing(seed, context))?.kind, LEFTOVER_KIND);
	assert.equal((await store.placeOf(seed, context))?.workspace, store.pi);

	const boss = await owner(server, context);
	const client = await server.client(boss, context);
	const board = await client.get(RoamThingsBoard, {}, context);
	const answered = () =>
		server.host.root(async (root) => {
			const things = await root.get(Things, {});
			return things.answerOf({ workspace: store.pi, thing: seed, callerKey: callerKey(boss) }, context);
		}, context);
	try {
		assert.notEqual(await answered(), null, "the orphan entry is answered before its removal");
		await board.rename({ thing: seed, name: "Renamed leftover" }, context);
		assert.equal((await store.thing(seed, context))?.name, "Renamed leftover");

		assert.equal(await board.remove({ thing: seed }, context), true);
		assert.equal(await store.thing(seed, context), undefined);
		assert.equal(await store.placeOf(seed, context), undefined);
		assert.equal(await answered(), null, "the World no longer answers the removed entry");
		assert.equal(await board.remove({ thing: seed }, context), false);
	} finally {
		board.release();
		client.close(context);
	}
	assert.deepEqual(server.errors, []);
	await server.close(context);
});
