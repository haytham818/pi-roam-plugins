// Server-only storage for roam-quota: each service's connection settings in one keyed
// document, and a hidden thing kind so manual API keys live in Pi's vault and go with their
// thing. Neither the connection document nor the public contract ever holds a key value.

import { EpochMs, method, nul, obj, type Static, str, ThingId, union } from "@earendil-works/pi-roam/v1";
import { ProviderId } from "@earendil-works/pi-roam/v1/providers";
import { Service, SourceMode } from "./contract.ts";
import { roamQuotaPlugin } from "./plugin.ts";

/** One service's stored connection, keyed by service. The key itself stays in Pi's vault. */
export const StoredConnection = obj({
	service: Service,
	mode: SourceMode,
	provider: union([ProviderId, nul()]),
	keyThing: union([ThingId, nul()]),
	keyToken: union([str({ min: 1, max: 200 }), nul()]),
	updatedAt: EpochMs,
});
export type StoredConnection = Static<typeof StoredConnection>;

/** A keyed connection document value; `null` means the default (automatic) connection. */
export const ConnectionEntry = obj({ connection: union([StoredConnection, nul()]) });

/** Each service's stored connection, keyed by `service`. */
export const Connections = roamQuotaPlugin.document("connections", {
	version: 1,
	schema: ConnectionEntry,
	keyed: true,
	persist: true,
	initial: () => ({ connection: null }),
	checkpointWhen: () => true,
});

/** The server's one writer/reader for the plugin's keyed connection document. */
export const QuotaStore = roamQuotaPlugin.local("store", {
	version: 1,
	params: {},
	members: {
		getConnection: method(obj({ service: Service }), union([StoredConnection, nul()])),
		setConnection: method(obj({ service: Service, connection: StoredConnection }), nul()),
	},
});

/** A hidden thing holding a manual API key in Pi's vault; it has no page and no ticks. */
export const QuotaKeyKind = roamQuotaPlugin.thing("key", {
	version: 1,
	ticks: {},
	input: obj({}),
});
