// The roam-autoname server facet: the seeded settings thing and its owner-only settings object, the session worker's
// settings/claim/apply object, and the page's manual regenerate request that starts the session's worker and calls it.

import {
	type Admission,
	type Admit,
	allow,
	constant,
	defineFacet,
	deny,
	epochNow,
	epochOf,
	forbidden,
	invalid,
	type PiRoamPrincipal,
	type SessionId,
	type Watchable,
	Workspace,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { admitOwner, callerKey, ServerRuntime, SessionAccess, thingServer } from "@earendil-works/pi-roam/v1/server";
import { SessionStart } from "@earendil-works/pi-roam/v1/sessions";
import {
	AutoName,
	AutoNameSession,
	type AutoNameSettings,
	AutoNameSettingsKind,
	AutoNameWorker,
	SettingsBoard,
} from "./contract.ts";
import { messages } from "./messages.ts";
import { AutoNameStore, SETTINGS_KEY, SessionsDoc, SettingsDoc, type StoredSettings } from "./own.server.ts";

/** Every tick of an object admitted whole. */
const ALL: Admission<Record<never, never>> = allow({});

const NOT_WORKER = deny("roam-autoname: only this session's worker reaches this object");
const NOT_EDITOR = deny("roam-autoname: only a person who may edit this session can rename it");

function admitWorkerOf(
	{ session }: { readonly session: SessionId },
	principal: PiRoamPrincipal,
	_self: unknown,
): Watchable<Admission<Record<never, never>>> {
	return constant(
		principal.kind === "server" || (principal.kind === "worker" && principal.session === session) ? ALL : NOT_WORKER,
	);
}

/** Admits people with Configure on the session's agent thing (editors and above), and the server. */
const admitEditor: Admit<typeof AutoName, PiRoamPrincipal> = ({ session }, principal, self) => {
	if (principal.kind === "server") return constant(ALL);
	if (principal.kind !== "person") return constant(NOT_EDITOR);
	const { answer } = self.get(SessionAccess, { session, callerKey: callerKey(principal) });
	return self.derive([answer], ([given]) => (given?.ticks.includes("configure") === true ? ALL : NOT_EDITOR));
};

function settingsView(stored: StoredSettings | null): AutoNameSettings {
	return {
		model: stored?.model ?? null,
		updatedAt: stored?.updatedAt ?? epochOf(0),
	};
}

/** The longest title stored; the same bound as a session name from its first message. */
const NAME_MAX = 100;

export default defineFacet((host) => {
	thingServer(host, AutoNameSettingsKind, {
		implement: () => ({}),
	});

	host.serve(AutoNameStore, (_params, self) => {
		const settings = self.document(SettingsDoc);
		const sessions = self.document(SessionsDoc);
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
			autoHandled: async ({ session }, ctx) => (await sessions.get(session, ctx))?.autoHandled === true,
			markAutoHandled: async ({ session }, ctx) => {
				await sessions.change(
					session,
					(draft) => {
						draft.autoHandled = true;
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
			const store = self.get(AutoNameStore, {});
			return {
				settings: async (_args, ctx) => settingsView(await store.getSettings({}, ctx)),
				update: async ({ model }, ctx) => {
					const next: StoredSettings = { model, updatedAt: epochNow() };
					await store.setSettings({ settings: next }, ctx);
					return settingsView(next);
				},
			};
		},
		{ admit: admitOwner, untraced: true },
	);

	host.serve(
		AutoNameSession,
		({ session }, _principal, _admitted, self) => {
			const store = self.get(AutoNameStore, {});
			const runtime = self.registry(ServerRuntime);
			return {
				configuration: async (_args, ctx) => (await store.getSettings({}, ctx))?.model ?? null,
				claimAuto: async (_args, ctx) => {
					if (await store.autoHandled({ session }, ctx)) return { first: false, model: null };
					const stored = await store.getSettings({}, ctx);
					await store.markAutoHandled({ session }, ctx);
					return { first: true, model: stored?.model ?? null };
				},
				apply: async ({ name }, ctx) => {
					const trimmed = name.replace(/[\s\p{Cc}]+/gu, " ").trim();
					if (trimmed.length === 0) {
						throw invalid("args", "roam-autoname: the name is empty", {
							message: messages.message("emptyTitle"),
						});
					}
					const end = /[\uD800-\uDBFF]/.test(trimmed[NAME_MAX - 1] ?? "") ? NAME_MAX - 1 : NAME_MAX;
					const finalName = trimmed.length <= NAME_MAX ? trimmed : trimmed.slice(0, end).trimEnd();
					await runtime.value.host.root(async (server) => {
						const ref = await server.get(Workspace, { workspace: session });
						try {
							const rename = withTicks(ref, "rename");
							if (rename === undefined) {
								throw forbidden("roam-autoname: this session can no longer be renamed");
							}
							await rename.setName({ name: finalName }, server);
						} finally {
							ref.release();
						}
					}, ctx);
					return { name: finalName };
				},
			};
		},
		{ admit: admitWorkerOf },
	);

	host.serve(
		AutoName,
		({ session }, _principal, _admitted, self) => {
			const runtime = self.registry(ServerRuntime);
			return {
				regenerate: async (_args, ctx) =>
					runtime.value.host.root(async (server) => {
						// Holds the session's start object until its worker is up, then the worker object while it works.
						await server.get(SessionStart, { session });
						const worker = await server.get(AutoNameWorker, { session });
						return worker.regenerate({}, server);
					}, ctx),
			};
		},
		{ admit: admitEditor },
	);
});
