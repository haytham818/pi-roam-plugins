// The roam-things server facet: an owner's board for entries left behind in Pi. Rename uses the things layer's own write;
// removing an orphaned entry (its kind no longer registered, typically a fixed seeded entry left after its plugin went)
// deletes its rows, updates the things store's caches in one synthetic commit so lists and pages follow, and does not
// wait for the missing plugin's `deleted` hook.

import { type Context, defineFacet, invalid, type ThingId } from "@earendil-works/pi-roam/v1";
import { admitOwner, ServerRuntime, ThingKinds, Things } from "@earendil-works/pi-roam/v1/server";
import { RoamThingsBoard } from "./contract.ts";
import { messages } from "./messages.ts";

/** The server facet: serves the owner's board. */
export default defineFacet((host) => {
	host.serve(
		RoamThingsBoard,
		(_params, _principal, _admitted, self) => {
			const runtime = self.registry(ServerRuntime);
			const kinds = self.registry(ThingKinds);
			const things = self.get(Things, {});

			const store = () => runtime.value.store;
			const tables = () => tableNames(store());

			return {
				rename: async ({ thing, name }: { thing: ThingId; name: string }, ctx: Context) => {
					const trimmed = name.trim();
					if (trimmed === "") {
						throw invalid("args", "roam.things: a name is required", { message: messages.message("emptyName") });
					}
					const row = await validateOrphan(store(), tables(), kinds.value, things, thing, ctx);
					if (row === null) {
						throw invalid("args", `roam.things: no entry ${thing}`, { message: messages.message("notFound") });
					}
					await things.rename({ thing, name: trimmed }, ctx);
					return null;
				},
				remove: async ({ thing }: { thing: ThingId }, ctx: Context) => {
					const s = store();
					const t = tables();
					const work = s.inLine(async () => {
						const row = await validateOrphan(s, t, kinds.value, things, thing, ctx);
						if (row === null) return false;
						const collected = collectRemoval(s, t, thing);
						await s.maintain(async (executor) => {
							const del = (table: string, column: string, value: string) =>
								executor.run(`DELETE FROM ${quote(table)} WHERE ${quote(column)} = ?`, value);
							await del(t.things, "thing", thing);
							await del(t.places, "thing", thing);
							await del(t.roles, "at", thing);
							await del(t.switches, "itemKey", `thing/${thing}`);
							await del(t.marks, "row", thing);
							await del(t.records, "thing", thing);
							await del(t.invites, "target", thing);
						});
						for (const { cache, changes } of collected) cache.adopt(changes, ctx);
						for (const { cache, changes } of collected) cache.tell(changes);
						const feed = collected[0]?.cache.commits;
						if (feed !== undefined) feed.tell(collected);
						return true;
					});
					return await work.done;
				},
			};
		},
		{ admit: admitOwner, untraced: true },
	);
});

type Store = ServerRuntime["store"];
type Cache = NonNullable<ReturnType<Store["caches"]["get"]>>;
type CacheChange = Parameters<Cache["adopt"]>[0][number];
type CachedRow = NonNullable<ReturnType<Cache["get"]>>;

type TableKey = "things" | "places" | "roles" | "switches" | "marks" | "records" | "invites";
type Tables = Readonly<Record<TableKey, string>>;
type EntryRow = { readonly kind: string; readonly name: string; readonly fixed: number; readonly keptBy: string };
type PlaceRow = { readonly workspace: string };

/** The tables of the things layer this board touches, by their SQL names in this store. */
function tableNames(store: Store): Tables {
	const find = (name: string): string => {
		const suffix = `:pi.things.${name}`;
		for (const table of store.tables.keys()) {
			if (table === suffix || table.endsWith(suffix)) return table;
		}
		throw invalid("args", `roam.things: the things table ${name} is missing`, {
			message: messages.message("unsupported"),
		});
	};
	return {
		things: find("things"),
		places: find("places"),
		roles: find("roles"),
		switches: find("switches"),
		marks: find("marks"),
		records: find("records"),
		invites: find("invites"),
	};
}

/** Quotes an SQL identifier. */
function quote(name: string): string {
	return `"${name.replaceAll('"', '""')}"`;
}

/**
 * Validates that `thing` is an entry in Pi whose kind is no longer registered, and not kept by a config file; answers
 * its row, or `null` when there is no such thing.
 */
async function validateOrphan(
	store: Store,
	tables: Tables,
	kinds: ReadonlyMap<string, unknown>,
	things: { pi(args: Record<never, never>, ctx: Context): Promise<string> },
	thing: ThingId,
	ctx: Context,
): Promise<EntryRow | null> {
	const row = await store.read(
		(executor) =>
			executor.get<EntryRow>(
				`SELECT "kind", "name", "fixed", "keptBy" FROM ${quote(tables.things)} WHERE "thing" = ?`,
				thing,
			),
		ctx,
	);
	if (row === undefined) return null;
	const place = await store.read(
		(executor) => executor.get<PlaceRow>(`SELECT "workspace" FROM ${quote(tables.places)} WHERE "thing" = ?`, thing),
		ctx,
	);
	const pi = await things.pi({}, ctx);
	if (place === undefined || place.workspace !== pi) {
		throw invalid("args", `roam.things: ${thing} does not live in Pi`, { message: messages.message("notInPi") });
	}
	if (row.keptBy !== "") {
		throw invalid("args", `roam.things: ${thing} is kept by a configuration file`, {
			message: messages.message("kept"),
		});
	}
	if (kinds.has(row.kind)) {
		throw invalid("args", `roam.things: ${row.kind} is still registered`, {
			message: messages.message("stillInstalled"),
		});
	}
	return row;
}

/** The cached rows a removal removes, one list per table cache, as the cache holds them now. */
function collectRemoval(
	store: Store,
	tables: Tables,
	thing: ThingId,
): readonly { readonly cache: Cache; readonly changes: CacheChange[] }[] {
	const out: { cache: Cache; changes: CacheChange[] }[] = [];
	const add = (table: string, build: (cache: Cache) => CacheChange[]) => {
		const cache = store.caches.get(table);
		if (cache === undefined) return;
		const changes = build(cache).filter((change) => change.before !== undefined);
		if (changes.length > 0) out.push({ cache, changes });
	};
	for (const required of [tables.things, tables.places]) {
		if (store.caches.get(required) === undefined) {
			throw invalid("args", `roam.things: the ${required} cache is missing`, {
				message: messages.message("unsupported"),
			});
		}
	}
	add(tables.things, (cache) => {
		const key = cache.keyOfKey({ thing });
		const before = cache.get({ thing });
		return key === undefined ? [] : [removal(key, before)];
	});
	add(tables.places, (cache) => {
		const key = cache.keyOfKey({ thing });
		const before = cache.get({ thing });
		return key === undefined ? [] : [removal(key, before)];
	});
	add(tables.roles, (cache) => {
		const changes: CacheChange[] = [];
		for (const [key, before] of cache.index("here").get(thing)) changes.push(removal(key, before));
		return changes;
	});
	add(tables.marks, (cache) => {
		const changes: CacheChange[] = [];
		for (const [key, before] of cache.index("byRow").get(thing)) changes.push(removal(key, before));
		return changes;
	});
	add(tables.switches, (cache) => {
		const changes: CacheChange[] = [];
		const itemKey = `thing/${thing}`;
		for (const row of cache.rows()) {
			if ((row as { itemKey?: unknown }).itemKey !== itemKey) continue;
			changes.push(removal(cache.keyOfRow(row), row));
		}
		return changes;
	});
	add(tables.invites, (cache) => {
		const changes: CacheChange[] = [];
		for (const row of cache.rows()) {
			if ((row as { target?: unknown }).target !== thing) continue;
			changes.push(removal(cache.keyOfRow(row), row));
		}
		return changes;
	});
	return out;
}

/** One cached row removed. */
function removal(key: string | number, before: CachedRow | undefined): CacheChange {
	return { key, before, after: undefined };
}
