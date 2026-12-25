// The roam-quota server facet: the owner-only `QuotaBoard` that reads a service's key from a
// linked Roam model provider (through `ModelProvider.authorize` on the server) or from Pi's
// vault for a manually entered key, queries the upstream usage/balance endpoint, and returns a
// dashboard whose public shape never includes a key.

import {
	type Ctx,
	defineFacet,
	type EpochMs,
	epochNow,
	epochOf,
	invalid,
	type KindName,
	PI_WORKSPACE,
	type PiRoamPrincipal,
	type Reference,
	type ThingId,
	ThingsList,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { ModelProvider, type ProviderId } from "@earendil-works/pi-roam/v1/providers";
import { admitOwner, makeThing, ServerRuntime, Things, thingAs, thingServer } from "@earendil-works/pi-roam/v1/server";
import { Secrets, withSecret } from "@earendil-works/pi-roam/v1/server/secrets";
import {
	type ConnectionView,
	type Dashboard,
	type DeepSeekBalance,
	type DeepSeekResult,
	type OpenCodeResult,
	type OpenCodeUsage,
	QuotaBoard,
	SERVICE_PROVIDER_KINDS,
	SERVICE_PROVIDER_TYPES,
	type Service,
} from "./contract.ts";
import { messages } from "./messages.ts";
import { Connections, QuotaKeyKind, QuotaStore, type StoredConnection } from "./own.server.ts";
import { roamQuotaPlugin } from "./plugin.ts";
import { deepSeekPricingAt } from "./pricing.ts";
import { fetchDeepSeekBalance, fetchOpenCodeUsage, requestSignal, ServiceError } from "./services.ts";

const SERVICE_NAME: Readonly<Record<Service, string>> = {
	"opencode-go": "OpenCode Go",
	deepseek: "DeepSeek",
};

const CACHE_MS = 60_000;
let opencodeCache: { readonly at: EpochMs; readonly usage: OpenCodeUsage } | undefined;
let deepseekCache: { readonly at: EpochMs; readonly balance: DeepSeekBalance } | undefined;

type ProviderCandidate = { readonly provider: ProviderId; readonly name: string };

type Resolved =
	| { readonly kind: "key"; readonly key: string }
	| { readonly kind: "not-configured"; readonly code: string; readonly message: string }
	| { readonly kind: "error"; readonly code: string; readonly message: string };

function defaultConnection(service: Service): StoredConnection {
	return {
		service,
		mode: "auto",
		provider: null,
		keyThing: null,
		keyToken: null,
		updatedAt: epochOf(0),
	};
}

function connectionView(
	service: Service,
	stored: StoredConnection,
	candidates: readonly ProviderCandidate[],
): ConnectionView {
	const effective =
		stored.mode === "auto"
			? candidates[0]
			: stored.mode === "provider"
				? candidates.find((candidate) => candidate.provider === stored.provider)
				: undefined;
	return {
		service,
		mode: stored.mode,
		provider:
			stored.mode === "manual" ? null : stored.mode === "provider" ? stored.provider : (effective?.provider ?? null),
		providerName: effective?.name ?? "",
		manualKey: stored.keyThing !== null && stored.keyToken !== null,
		updatedAt: stored.updatedAt,
	};
}

function errorFrom(error: unknown): { readonly code: string; readonly message: string } {
	if (error instanceof ServiceError) return { code: error.code, message: error.message };
	if (error instanceof Error) return { code: "unexpected", message: error.message };
	return { code: "unexpected", message: String(error) };
}

export default defineFacet((host) => {
	thingServer(host, QuotaKeyKind, {
		implement: () => ({}),
	});

	host.serve(QuotaStore, (_params, self) => {
		const entries = self.document(Connections);
		return {
			getConnection: async ({ service }, ctx) => (await entries.get(service, ctx))?.connection ?? null,
			setConnection: async ({ service, connection }, ctx) => {
				await entries.change(
					service,
					(draft) => {
						draft.connection = connection;
					},
					ctx,
				);
				return null;
			},
		};
	});

	host.serve(
		QuotaBoard,
		(_params, _principal, _admitted, self) => {
			const store = self.get(QuotaStore, {});
			const runtime = self.registry(ServerRuntime);
			const asProvider = thingAs(self, ModelProvider);

			const readConnection = async (ctx: Ctx<PiRoamPrincipal>, service: Service): Promise<StoredConnection> => {
				const found = await store.getConnection({ service }, ctx);
				return found ?? defaultConnection(service);
			};

			const listProviders = async (ctx: Ctx<PiRoamPrincipal>, service: Service): Promise<ProviderCandidate[]> => {
				const kind = SERVICE_PROVIDER_KINDS[service] as KindName;
				try {
					const listRef = await ctx.get(ThingsList, { workspace: PI_WORKSPACE, kind, from: "here" });
					try {
						const watch = await listRef.list.watch(ctx);
						try {
							return watch.value.rows
								.filter((row) => row.available && !row.hidden && row.blocked === null)
								.map((row) => ({ provider: row.thing as ProviderId, name: row.name }));
						} finally {
							await watch.stop();
						}
					} finally {
						listRef.release();
					}
				} catch {
					return [];
				}
			};

			const dropVaulted = async (thing: ThingId, token: string, ctx: Ctx<PiRoamPrincipal>): Promise<void> => {
				await runtime.value.host.root(async (server) => {
					const secrets = await server.get(Secrets, {});
					const things = await server.get(Things, {});
					await secrets.remove({ thing, token }, server).catch(() => {});
					await things.remove({ thing }, server).catch(() => {});
				}, ctx);
			};

			const resolveKey = async (
				server: Ctx<PiRoamPrincipal>,
				secrets: Reference<typeof Secrets>,
				service: Service,
				stored: StoredConnection,
				candidates: readonly ProviderCandidate[],
			): Promise<Resolved> => {
				if (stored.mode === "manual") {
					if (stored.keyThing === null || stored.keyToken === null) {
						return { kind: "not-configured", code: "no-key", message: "No API key is configured." };
					}
					try {
						const value = await withSecret(
							secrets,
							{ thing: stored.keyThing, token: stored.keyToken },
							(bytes) => new TextDecoder().decode(bytes),
							server,
						);
						if (value.length === 0) {
							return { kind: "error", code: "vault", message: "The saved API key is empty." };
						}
						return { kind: "key", key: value };
					} catch {
						return { kind: "error", code: "vault", message: "The saved API key couldn't be unlocked." };
					}
				}

				const candidate =
					stored.mode === "auto" ? candidates[0] : candidates.find((item) => item.provider === stored.provider);
				const provider = stored.mode === "provider" ? stored.provider : candidate?.provider;
				if (provider === null || provider === undefined) {
					return {
						kind: "not-configured",
						code: "no-provider",
						message: `No ${SERVICE_NAME[service]} provider found in Roam.`,
					};
				}
				const providerName = candidate?.name ?? "";
				let providerRef: Awaited<ReturnType<typeof asProvider>>;
				try {
					providerRef = await asProvider({ workspace: PI_WORKSPACE, thing: provider }, server);
				} catch {
					return {
						kind: "error",
						code: "provider-key",
						message: `Roam couldn't open the ${SERVICE_NAME[service]} provider.`,
					};
				}
				try {
					const info = providerRef.info.value;
					if (info.providerType !== SERVICE_PROVIDER_TYPES[service]) {
						return {
							kind: "error",
							code: "provider-key",
							message: `The selected Roam provider is not ${SERVICE_NAME[service]}.`,
						};
					}
					if (info.status === "signInAgain") {
						return {
							kind: "error",
							code: "provider-sign-in",
							message: `The Roam provider “${providerName || provider}” needs to sign in again.`,
						};
					}
					const usable = withTicks(providerRef, "use");
					if (usable === undefined) {
						return {
							kind: "error",
							code: "provider-key",
							message: "Roam didn't grant use of this provider.",
						};
					}
					let auth: Awaited<ReturnType<typeof usable.authorize>>;
					try {
						auth = await usable.authorize({}, server);
					} catch {
						return {
							kind: "error",
							code: "provider-key",
							message: `Roam couldn't read the API key from this provider (${providerName || provider}).`,
						};
					}
					const key = auth.auth.apiKey;
					if (typeof key !== "string" || key.length === 0) {
						return {
							kind: "error",
							code: "provider-key",
							message: "The Roam provider has no API key to read.",
						};
					}
					return { kind: "key", key };
				} finally {
					providerRef.release();
				}
			};

			const openCodeResult = async (
				resolved: Resolved | undefined,
				signal: AbortSignal,
			): Promise<OpenCodeResult> => {
				if (resolved === undefined) {
					return { kind: "error", code: "unexpected", message: "No key was resolved." };
				}
				if (resolved.kind === "not-configured") return resolved;
				if (resolved.kind === "error") return resolved;
				try {
					const usage = await fetchOpenCodeUsage(resolved.key, signal);
					const fetchedAt = epochNow();
					opencodeCache = { at: fetchedAt, usage };
					return { kind: "ok", usage, fetchedAt };
				} catch (error) {
					return { kind: "error", ...errorFrom(error) };
				}
			};

			const deepSeekResult = async (
				resolved: Resolved | undefined,
				signal: AbortSignal,
			): Promise<DeepSeekResult> => {
				if (resolved === undefined) {
					return { kind: "error", code: "unexpected", message: "No key was resolved." };
				}
				if (resolved.kind === "not-configured") return resolved;
				if (resolved.kind === "error") return resolved;
				try {
					const balance = await fetchDeepSeekBalance(resolved.key, signal);
					const fetchedAt = epochNow();
					deepseekCache = { at: fetchedAt, balance };
					return { kind: "ok", balance, fetchedAt };
				} catch (error) {
					return { kind: "error", ...errorFrom(error) };
				}
			};

			return {
				dashboard: async ({ refresh }, ctx) => {
					const now = epochNow();
					const [opencodeConn, deepseekConn, opencodeCandidates, deepseekCandidates] = await Promise.all([
						readConnection(ctx, "opencode-go"),
						readConnection(ctx, "deepseek"),
						listProviders(ctx, "opencode-go"),
						listProviders(ctx, "deepseek"),
					]);
					const force = refresh === true;
					const useOpenCodeCache = !force && opencodeCache !== undefined && now - opencodeCache.at < CACHE_MS;
					const useDeepSeekCache = !force && deepseekCache !== undefined && now - deepseekCache.at < CACHE_MS;

					let resolved: { opencode?: Resolved; deepseek?: Resolved } = {};
					if (!useOpenCodeCache || !useDeepSeekCache) {
						resolved = await runtime.value.host.root(async (server) => {
							const secrets = await server.get(Secrets, {});
							return {
								opencode: useOpenCodeCache
									? undefined
									: await resolveKey(server, secrets, "opencode-go", opencodeConn, opencodeCandidates),
								deepseek: useDeepSeekCache
									? undefined
									: await resolveKey(server, secrets, "deepseek", deepseekConn, deepseekCandidates),
							};
						}, ctx);
					}

					const signal = requestSignal(ctx.abortSignal);
					const [opencodeGo, deepseek] = await Promise.all([
						useOpenCodeCache && opencodeCache !== undefined
							? Promise.resolve<OpenCodeResult>({
									kind: "ok",
									usage: opencodeCache.usage,
									fetchedAt: opencodeCache.at,
								})
							: openCodeResult(resolved.opencode, signal),
						useDeepSeekCache && deepseekCache !== undefined
							? Promise.resolve<DeepSeekResult>({
									kind: "ok",
									balance: deepseekCache.balance,
									fetchedAt: deepseekCache.at,
								})
							: deepSeekResult(resolved.deepseek, signal),
					]);

					const after = epochNow();
					const dashboard: Dashboard = {
						connections: {
							opencodeGo: connectionView("opencode-go", opencodeConn, opencodeCandidates),
							deepseek: connectionView("deepseek", deepseekConn, deepseekCandidates),
						},
						opencodeGo,
						deepseek,
						pricing: deepSeekPricingAt(after),
						generatedAt: after,
					};
					return dashboard;
				},

				updateConnection: async ({ service, mode, provider, apiKey }, ctx) => {
					if (mode === "provider" && (provider === undefined || provider === null)) {
						throw invalid("args", "roam-quota: choose a provider", {
							message: messages.message("chooseProvider"),
						});
					}
					const previous = await readConnection(ctx, service);
					const now = epochNow();
					const next: StoredConnection = {
						service,
						mode,
						provider: mode === "provider" ? (provider ?? null) : null,
						keyThing: previous.keyThing,
						keyToken: previous.keyToken,
						updatedAt: now,
					};
					let created: { readonly thing: ThingId; readonly token: string } | undefined;
					if (mode === "manual") {
						if (apiKey !== undefined) {
							const value = apiKey.trim();
							if (value.length === 0) {
								throw invalid("args", "roam-quota: API key is empty", {
									message: messages.message("enterKey"),
								});
							}
							created = await runtime.value.host.root(async (server) => {
								const things = await server.get(Things, {});
								const secrets = await server.get(Secrets, {});
								const pi = await things.pi({}, server);
								const { thing } = await makeThing(
									things,
									QuotaKeyKind,
									{
										workspace: pi,
										name: `Quota key (${SERVICE_NAME[service]})`,
										input: {},
										by: { kind: "plugin", plugin: roamQuotaPlugin.name },
									},
									server,
								);
								const bytes = new TextEncoder().encode(value);
								let token: string;
								try {
									token = await secrets.put({ thing, value: bytes }, server);
								} finally {
									bytes.fill(0);
								}
								return { thing, token };
							}, ctx);
							next.keyThing = created.thing;
							next.keyToken = created.token;
						} else if (previous.keyThing === null || previous.keyToken === null) {
							throw invalid("args", "roam-quota: enter an API key", {
								message: messages.message("enterKey"),
							});
						}
					} else {
						next.keyThing = null;
						next.keyToken = null;
					}

					try {
						await store.setConnection({ service, connection: next }, ctx);
					} catch (error) {
						if (created !== undefined) {
							await dropVaulted(created.thing, created.token, ctx).catch(() => {});
						}
						throw error;
					}

					if (
						previous.keyThing !== null &&
						previous.keyToken !== null &&
						(created !== undefined || mode !== "manual")
					) {
						await dropVaulted(previous.keyThing, previous.keyToken, ctx).catch(() => {});
					}

					if (service === "opencode-go") opencodeCache = undefined;
					else deepseekCache = undefined;

					const candidates = await listProviders(ctx, service);
					return connectionView(service, next, candidates);
				},
			};
		},
		{ admit: admitOwner, untraced: true },
	);
});
