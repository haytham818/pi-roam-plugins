// The roam-compaction server facet: the seeded settings thing and its owner-only settings object, and the saved
// policy's live view for the session workers (`CompactionConfig`).

import {
	type Admission,
	allow,
	constant,
	defineFacet,
	deny,
	epochNow,
	epochOf,
	type PiRoamPrincipal,
	type Watchable,
} from "@earendil-works/pi-roam/v1";
import { admitOwner, thingServer } from "@earendil-works/pi-roam/v1/server";
import {
	type CompactionChange,
	CompactionConfig,
	type CompactionPolicyValue,
	CompactionSettingsKind,
	type CompactionSettingsView,
	SettingsBoard,
} from "./contract.ts";
import { CompactionStore, SETTINGS_KEY, SettingsDoc, type StoredSettings } from "./own.server.ts";

/** Every tick of an object admitted whole. */
const ALL: Admission<Record<never, never>> = allow({});

const NOT_WORKER = deny("roam-compaction: only a session's worker reads the compaction settings");

/** Admits the server and every session's worker (the policy is Pi-wide, not per session). */
function admitWorkerOf(
	_params: Record<never, never>,
	principal: PiRoamPrincipal,
	_self: unknown,
): Watchable<Admission<Record<never, never>>> {
	return constant(principal.kind === "server" || principal.kind === "worker" ? ALL : NOT_WORKER);
}

/** The saved settings as the Settings part sees them: null fields use Durable's defaults. */
function settingsView(stored: StoredSettings | null): CompactionSettingsView {
	const policy = stored?.policy ?? null;
	return {
		enabled: policy?.enabled ?? true,
		reserveTokens: policy?.reserveTokens ?? null,
		keepRecentTokens: policy?.keepRecentTokens ?? null,
		backgroundTokens: policy?.backgroundTokens ?? null,
		updatedAt: stored?.updatedAt ?? epochOf(0),
	};
}

/** The policy a settings change saves: the switch stored only when off, each amount only when chosen; all defaults: null. */
function policyOf(change: CompactionChange): CompactionPolicyValue | null {
	const policy: CompactionPolicyValue = {
		...(change.enabled === false ? { enabled: false } : {}),
		...(change.reserveTokens === null ? {} : { reserveTokens: change.reserveTokens }),
		...(change.keepRecentTokens === null ? {} : { keepRecentTokens: change.keepRecentTokens }),
		...(change.backgroundTokens === null ? {} : { backgroundTokens: change.backgroundTokens }),
	};
	return Object.keys(policy).length === 0 ? null : policy;
}

export default defineFacet((host) => {
	thingServer(host, CompactionSettingsKind, {
		implement: () => ({}),
	});

	host.serve(CompactionStore, (_params, self) => {
		const entries = self.document(SettingsDoc);
		return {
			settings: entries,
			getSettings: async (_args, ctx) => (await entries.get(SETTINGS_KEY, ctx))?.settings ?? null,
			setSettings: async ({ settings: next }, ctx) => {
				await entries.change(
					SETTINGS_KEY,
					(draft) => {
						draft.settings = next;
					},
					ctx,
				);
				return null;
			},
		};
	});

	host.serve(
		SettingsBoard,
		(_params, _principal, _admitted, self) => {
			const store = self.get(CompactionStore, {});
			return {
				settings: async (_args, ctx) => settingsView(await store.getSettings({}, ctx)),
				update: async (change, ctx) => {
					const next: StoredSettings = { policy: policyOf(change), updatedAt: epochNow() };
					await store.setSettings({ settings: next }, ctx);
					return settingsView(next);
				},
			};
		},
		{ admit: admitOwner, untraced: true },
	);

	host.serve(
		CompactionConfig,
		(_params, _principal, _admitted, self) => {
			const store = self.get(CompactionStore, {});
			const saved = store.settings.at(SETTINGS_KEY);
			return {
				policy: self.derive([saved], ([entry]) => entry.settings?.policy ?? null),
			};
		},
		{ admit: admitWorkerOf },
	);
});
