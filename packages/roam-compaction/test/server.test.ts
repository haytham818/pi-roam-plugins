// The roam-compaction server side: the owner's settings object saves the thresholds, clears them back to Durable's
// defaults, refuses amounts that are not whole non-negative numbers, and the saved policy is the live
// `CompactionConfig` state a session's worker follows.

import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	type PiRoamPrincipal,
	type Reference,
} from "@earendil-works/pi-roam/v1";
import {
	owner,
	type PagePerson,
	TEST_MODEL_PROVIDER,
	type TestServer,
	testServer,
} from "@earendil-works/pi-roam/v1/testing";
import { CompactionConfig, type CompactionPolicyValue, SettingsBoard } from "../contract.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

let t: TestServer;
let user: PagePerson;

beforeEach(async () => {
	t = await testServer({ plugins: [ROOT, TEST_MODEL_PROVIDER] }, context);
	user = await owner(t, context);
});

afterEach(async () => {
	await t?.close(context);
});

/** Runs `fn` with the owner's settings object, released after. */
async function withBoard<T>(fn: (board: Reference<typeof SettingsBoard>) => Promise<T>): Promise<T> {
	const client = await t.client(user, context);
	const board = await client.get(SettingsBoard, {}, context);
	try {
		return await fn(board);
	} finally {
		board.release();
	}
}

/** The policy the workers follow now, read as the server (admits the server and workers). */
function savedPolicy(): Promise<CompactionPolicyValue | null> {
	return t.host.root(async (ctx: Ctx<PiRoamPrincipal>) => {
		const config = await ctx.get(CompactionConfig, {});
		try {
			const watch = await config.policy.watch(ctx);
			try {
				return watch.value;
			} finally {
				await watch.stop();
			}
		} finally {
			config.release();
		}
	}, context);
}

it("saves the owner's thresholds and clears them back to Durable's defaults", async () => {
	const before = await withBoard((board) => board.settings({}, context));
	assert.equal(before.enabled, true);
	assert.equal(before.reserveTokens, null);
	assert.equal(before.keepRecentTokens, null);
	assert.equal(before.backgroundTokens, null);
	assert.equal(await savedPolicy(), null);

	const saved = await withBoard((board) =>
		board.update({ enabled: false, reserveTokens: 8000, keepRecentTokens: 12000, backgroundTokens: 0 }, context),
	);
	assert.equal(saved.enabled, false);
	assert.equal(saved.reserveTokens, 8000);
	assert.equal(saved.keepRecentTokens, 12000);
	assert.equal(saved.backgroundTokens, 0);
	assert.deepEqual(await savedPolicy(), {
		enabled: false,
		reserveTokens: 8000,
		keepRecentTokens: 12000,
		backgroundTokens: 0,
	});

	const cleared = await withBoard((board) =>
		board.update({ enabled: true, reserveTokens: null, keepRecentTokens: null, backgroundTokens: null }, context),
	);
	assert.equal(cleared.enabled, true);
	assert.equal(cleared.reserveTokens, null);
	assert.equal(cleared.keepRecentTokens, null);
	assert.equal(cleared.backgroundTokens, null);
	assert.equal(await savedPolicy(), null);
});

it("refuses thresholds that are not whole non-negative numbers", async () => {
	await withBoard(async (board) => {
		await assert.rejects(() =>
			board.update({ enabled: true, reserveTokens: -1, keepRecentTokens: null, backgroundTokens: null }, context),
		);
		await assert.rejects(() =>
			board.update({ enabled: true, reserveTokens: 1.5, keepRecentTokens: null, backgroundTokens: null }, context),
		);
	});
	const after = await withBoard((board) => board.settings({}, context));
	assert.equal(after.reserveTokens, null);
	assert.equal(await savedPolicy(), null);
});
