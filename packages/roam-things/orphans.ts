// The entries left behind by uninstalled plugins, shared by the page's BoardHold and the ChoiceRow replacement: a
// small external store so the settings list's row menus can offer Delete without a round trip per row.

import type { KindName, ThingId } from "@earendil-works/pi-roam/v1";

/** One entry whose kind is no longer registered and that is fixed in Pi (a seeded entry left after its plugin went). */
export type OrphanEntry = {
	readonly thing: ThingId;
	readonly kind: KindName;
	readonly name: string;
};

let snapshot: ReadonlyMap<ThingId, OrphanEntry> = new Map();
const listeners = new Set<() => void>();

/** The current orphans, as a stable snapshot for `useSyncExternalStore`. */
export function orphanEntries(): ReadonlyMap<ThingId, OrphanEntry> {
	return snapshot;
}

/** Subscribes to changes of the orphans; answers the unsubscribe. */
export function subscribeOrphans(listener: () => void): () => void {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

/** Publishes the orphans the page currently sees; unchanged maps keep the old snapshot and tell nobody. */
export function publishOrphans(next: ReadonlyMap<ThingId, OrphanEntry>): void {
	if (sameOrphans(snapshot, next)) return;
	snapshot = next;
	for (const listener of listeners) listener();
}

/** Whether two orphan maps hold the same entries. */
function sameOrphans(a: ReadonlyMap<ThingId, OrphanEntry>, b: ReadonlyMap<ThingId, OrphanEntry>): boolean {
	if (a.size !== b.size) return false;
	for (const [thing, entry] of a) {
		const other = b.get(thing);
		if (other === undefined || other.kind !== entry.kind || other.name !== entry.name) return false;
	}
	return true;
}
