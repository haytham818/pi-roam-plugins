// The roam-ask server facet: the questionnaire request type the agents' `ask` tool raises, the ask tools kind's
// switches, the seeded settings thing with its owner-only settings object, and the worker's read of whether Pi's
// built-in ask tool is blocked.

import {
	type Admission,
	allow,
	constant,
	defineFacet,
	deny,
	epochNow,
	epochOf,
	type PiRoamPrincipal,
	type SessionId,
	type Watchable,
} from "@earendil-works/pi-roam/v1";
import { switchesValue } from "@earendil-works/pi-roam/v1/harness";
import { admitOwner, serveRequestTypes, thingServer } from "@earendil-works/pi-roam/v1/server";
import { serveToolSwitches } from "@earendil-works/pi-roam/v1/server/harness";
import {
	ASK_SWITCHES,
	AskConfig,
	AskRequest,
	type AskSettings,
	AskSettingsKind,
	AskToolsKind,
	SettingsBoard,
} from "./contract.ts";
import { AskStore, SETTINGS_KEY, SettingsDoc, type StoredSettings } from "./own.server.ts";
import { roamAskPlugin } from "./plugin.ts";

/** Every tick of an object admitted whole. */
const ALL: Admission<Record<never, never>> = allow({});

const NOT_WORKER = deny("roam-ask: only this session's worker reads the ask settings");

function admitWorkerOf(
	{ session }: { readonly session: SessionId },
	principal: PiRoamPrincipal,
	_self: unknown,
): Watchable<Admission<Record<never, never>>> {
	return constant(
		principal.kind === "server" || (principal.kind === "worker" && principal.session === session) ? ALL : NOT_WORKER,
	);
}

/** The saved settings as the owner's Settings part shows them. */
function settingsView(stored: StoredSettings | null): AskSettings {
	return {
		blockBuiltinAsk: stored?.blockBuiltinAsk ?? false,
		updatedAt: stored?.updatedAt ?? epochOf(0),
	};
}

/** The ask tools' switches, a value per thing (`switchesValue`). */
const AskSwitches = roamAskPlugin.thingValue(AskToolsKind, "switches", switchesValue(ASK_SWITCHES));

export default defineFacet((host, self) => {
	serveRequestTypes(self, [AskRequest]);
	serveToolSwitches(host, AskToolsKind, ASK_SWITCHES, AskSwitches);
	thingServer(host, AskSettingsKind, {
		implement: () => ({}),
	});

	host.serve(AskStore, (_params, self) => {
		const settings = self.document(SettingsDoc);
		return {
			getSettings: async (_args, ctx) => (await settings.get(SETTINGS_KEY, ctx))?.settings ?? null,
			setSettings: async ({ settings: next }, ctx) => {
				await settings.change(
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
			const store = self.get(AskStore, {});
			return {
				settings: async (_args, ctx) => settingsView(await store.getSettings({}, ctx)),
				update: async ({ blockBuiltinAsk }, ctx) => {
					const next: StoredSettings = { blockBuiltinAsk, updatedAt: epochNow() };
					await store.setSettings({ settings: next }, ctx);
					return settingsView(next);
				},
			};
		},
		{ admit: admitOwner, untraced: true },
	);

	host.serve(
		AskConfig,
		(_params, _principal, _admitted, self) => {
			const store = self.get(AskStore, {});
			return {
				blocksBuiltinAsk: async (_args, ctx) => (await store.getSettings({}, ctx))?.blockBuiltinAsk ?? false,
			};
		},
		{ admit: admitWorkerOf },
	);
});
