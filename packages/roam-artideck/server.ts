// The roam-artideck server facet: Artideck's per-session activity in the server's store, the remote object pages read
// it through, the owner-only settings board that checks and installs Artideck's integration, and the route the
// integration command posts Artideck's events to.

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import {
	type Admission,
	type Admit,
	allow,
	type Ctx,
	checkValue,
	constant,
	contribute,
	defineFacet,
	deny,
	epochNow,
	isChordError,
	type JsonValue,
	type PiRoamPrincipal,
	SessionId,
	type Watchable,
} from "@earendil-works/pi-roam/v1";
import {
	admitOwner,
	callerKey,
	Http,
	type HttpRequest,
	type HttpResponse,
	ServerRuntime,
	SessionAccess,
	thingServer,
} from "@earendil-works/pi-roam/v1/server";
import { SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import {
	artideckStatus,
	connectionFilePath,
	ensureConnectionFile,
	installIntegration,
	publishConnection,
} from "./artideck-cli.ts";
import { artideckProxy } from "./artideck-proxy.ts";
import {
	ArtideckSession,
	ArtideckSettingsKind,
	type InstallResult,
	MAX_RECENT_ARTIFACTS,
	MAX_WAITING_ARTIFACTS,
	SettingsBoard,
} from "./contract.ts";
import { ArtideckStore, SessionDoc } from "./own.server.ts";
import { roamArtideckPlugin } from "./plugin.ts";

/** Every tick of an object admitted whole. */
const ALLOWED: Admission<Record<never, never>> = allow({});
const DENIED = deny("roam-artideck: no access to this session");

/** Admits people let in on the session's agent thing (Read), the session's own worker and the server. */
const admitSession: Admit<typeof ArtideckSession, PiRoamPrincipal> = ({ session }, principal, self) => {
	switch (principal.kind) {
		case "server":
			return constant(ALLOWED);
		case "worker":
			return constant(principal.session === session ? ALLOWED : DENIED);
		case "person": {
			const { answer } = self.get(SessionAccess, { session, callerKey: callerKey(principal) });
			const live: Watchable<Admission<Record<never, never>>> = self.derive(
				[answer],
				([given]): Admission<Record<never, never>> => (given?.ticks.includes("read") === true ? ALLOWED : DENIED),
			);
			return live;
		}
	}
};

/** The route path Artideck's integration command posts events to. */
export const INTEGRATION_ROUTE = roamArtideckPlugin.route("integration");

/** A JSON response. */
function json(status: number, value: JsonValue): HttpResponse {
	return { kind: "json", status, value };
}

/** A response for a malformed request. */
function badRequest(message: string): HttpResponse {
	return json(400, { ok: false, error: message });
}

/** Whether two tokens agree, in time independent of where they differ. */
function sameToken(given: string, expected: string): boolean {
	const a = Buffer.from(given, "utf8");
	const b = Buffer.from(expected, "utf8");
	return a.length === b.length && timingSafeEqual(a, b);
}

/** `value` as a plain JSON object, or undefined. */
function asRecord(value: unknown): Record<string, unknown> | undefined {
	return typeof value === "object" && value !== null && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: undefined;
}

/** A non-empty string field of `record`, trimmed and bounded, or undefined. */
function textField(record: Record<string, unknown>, name: string, max: number): string | undefined {
	const value = record[name];
	if (typeof value !== "string") return undefined;
	const trimmed = value.trim();
	return trimmed.length === 0 ? undefined : trimmed.slice(0, max);
}

/** The origin of `url` when it is an http(s) link, else undefined. */
function originOf(url: string): string | undefined {
	try {
		const parsed = new URL(url);
		return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.origin : undefined;
	} catch {
		return undefined;
	}
}

/** A readable message for an error that reached the route. */
function errorText(error: unknown): string {
	if (isChordError(error)) return error.message;
	if (error instanceof Error) return error.message;
	return String(error);
}

/** Whether a failed delivery to a session may succeed when Artideck tries again later. */
function retryable(error: unknown): boolean {
	if (!isChordError(error)) return false;
	return (
		error.code === "not_ready" ||
		error.code === "unavailable" ||
		error.code === "aborted" ||
		(error.code === "released" && error.reason !== "ended")
	);
}

/** Sends `prompt` to `session`'s main conversation as a plugin message. */
async function deliverFeedback(
	runtime: ServerRuntime,
	session: SessionId,
	prompt: string,
	requestId: string,
	ctx: Ctx,
): Promise<HttpResponse> {
	try {
		await runtime.host.root(async (root) => {
			const control = await root.get(SessionControl, { session });
			await control.send(
				{
					text: prompt,
					author: { kind: "plugin", plugin: roamArtideckPlugin.name, name: "Artideck" },
					requestId,
					whenBusy: "followUp",
				},
				root,
			);
		}, ctx);
		return json(200, { ok: true });
	} catch (error) {
		const message = errorText(error);
		return retryable(error) ? json(409, { ok: false, error: message }) : json(422, { ok: false, error: message });
	}
}

/** Handles one Artideck event posted by the integration command. */
async function handleEvent(
	runtime: ServerRuntime,
	event: string,
	payload: Record<string, unknown>,
	ctx: Ctx,
): Promise<HttpResponse> {
	if (event !== "feedback" && event !== "waiting" && event !== "settled" && event !== "checked") {
		return json(200, { ok: true, ignored: true });
	}
	const artifact = textField(payload, "artifact", 200);
	if (artifact === undefined) return badRequest("roam-artideck: the event has no artifact");
	const conversation = payload.conversation;
	if (typeof conversation !== "string" || checkValue(SessionId, conversation) !== undefined) {
		return badRequest("roam-artideck: the event names no session");
	}
	const session = conversation as SessionId;
	switch (event) {
		case "waiting": {
			const waiting = {
				artifact,
				title: textField(payload, "title", 400) ?? artifact,
				count:
					typeof payload.count === "number" && Number.isInteger(payload.count) && payload.count > 0
						? Math.min(payload.count, 100_000)
						: 0,
				since: epochNow(),
			};
			const store = await ctx.get(ArtideckStore, {});
			await store.noteWaiting({ session, waiting }, ctx);
			return json(200, { ok: true, state: { session, artifact } });
		}
		case "settled": {
			const store = await ctx.get(ArtideckStore, {});
			await store.clearWaiting({ session, artifact }, ctx);
			return json(200, { ok: true });
		}
		case "checked": {
			const url = textField(payload, "url", 4000) ?? "";
			const libraryUrl = originOf(url);
			const store = await ctx.get(ArtideckStore, {});
			await store.noteChecked(
				{
					session,
					artifact: {
						artifact,
						title: textField(payload, "title", 400) ?? artifact,
						type: textField(payload, "type", 40) ?? artifact.split("/")[0] ?? "document",
						url,
						checkedAt: epochNow(),
					},
					...(libraryUrl === undefined ? {} : { libraryUrl }),
				},
				ctx,
			);
			return json(200, { ok: true });
		}
		case "feedback": {
			const prompt =
				textField(payload, "prompt", 1_000_000) ??
				`Artideck: the person sent feedback on ${artifact}. Run \`adeck comment list --sections all --detail --artifact ${artifact}\` and act on it.`;
			// The whole event: a retry of the same event has the same id and is taken once, while an identical comment
			// posted later has its own comment ids and is delivered again.
			const requestId = `artideck:${createHash("sha256").update(JSON.stringify(payload)).digest("hex")}`;
			return deliverFeedback(runtime, session, prompt, requestId, ctx);
		}
	}
}

/** Handles one POST from the integration command: verifies the token and passes the event on. */
async function handleIntegration(
	request: HttpRequest,
	ctx: Ctx,
	runtime: ServerRuntime,
	token: string,
): Promise<HttpResponse> {
	let body: unknown;
	try {
		body = await request.json(8 * 1024 * 1024);
	} catch {
		return badRequest("roam-artideck: the body is not JSON");
	}
	const envelope = asRecord(body);
	if (
		envelope === undefined ||
		typeof envelope.token !== "string" ||
		typeof envelope.event !== "string" ||
		!("payload" in envelope)
	) {
		return badRequest("roam-artideck: the body is not an integration event");
	}
	if (!sameToken(envelope.token, token)) return json(401, { ok: false, error: "roam-artideck: bad token" });
	const payload = asRecord(envelope.payload);
	if (payload === undefined) return badRequest("roam-artideck: the event payload is not an object");
	return handleEvent(runtime, envelope.event, payload, ctx);
}

export default defineFacet((host) => {
	thingServer(host, ArtideckSettingsKind, {
		implement: () => ({}),
	});

	host.serve(ArtideckStore, (_params, self) => {
		const stored = self.document(SessionDoc);
		return {
			states: stored,
			noteWaiting: async ({ session, waiting }, ctx) => {
				await stored.change(
					session,
					(draft) => {
						const rest = draft.waiting.filter((entry) => entry.artifact !== waiting.artifact);
						draft.waiting = [waiting, ...rest].slice(0, MAX_WAITING_ARTIFACTS);
					},
					ctx,
				);
				return null;
			},
			clearWaiting: async ({ session, artifact }, ctx) => {
				await stored.change(
					session,
					(draft) => {
						draft.waiting = draft.waiting.filter((entry) => entry.artifact !== artifact);
					},
					ctx,
				);
				return null;
			},
			noteChecked: async ({ session, artifact, libraryUrl }, ctx) => {
				await stored.change(
					session,
					(draft) => {
						const rest = draft.artifacts.filter((entry) => entry.artifact !== artifact.artifact);
						draft.artifacts = [artifact, ...rest].slice(0, MAX_RECENT_ARTIFACTS);
						if (libraryUrl !== undefined && libraryUrl.length > 0) draft.libraryUrl = libraryUrl;
					},
					ctx,
				);
				return null;
			},
		};
	});

	host.serve(
		ArtideckSession,
		({ session }, _principal, _admitted, self) => {
			const store = self.get(ArtideckStore, {});
			const entry = store.states.at(session);
			const waiting = self.derive([entry], ([value]) => value.waiting);
			const artifacts = self.derive([entry], ([value]) => value.artifacts);
			const libraryUrl = self.derive([entry], ([value]) => value.libraryUrl);
			return { waiting, artifacts, libraryUrl };
		},
		{ admit: admitSession },
	);

	// One token per server generation: the route requires it and the connection file carries it to the integration.
	const token = randomBytes(32).toString("hex");
	host.serve(
		SettingsBoard,
		(_params, _principal, _admitted, self) => {
			const runtime = self.registry(ServerRuntime);
			const rt = runtime.value;
			return {
				status: async (_args, ctx) => artideckStatus(rt, ctx.abortSignal),
				installIntegration: async (_args, ctx) => {
					if (!(await ensureConnectionFile(rt, token))) {
						const failed: InstallResult = {
							kind: "failed",
							error: "Pi Roam's server is not listening yet. Try again in a moment.",
						};
						return failed;
					}
					return installIntegration(rt, connectionFilePath(rt), ctx.abortSignal);
				},
			};
		},
		{ admit: admitOwner, untraced: true },
	);

	contribute(host, roamArtideckPlugin.id("proxy"), (self) => {
		const runtime = self.registry(ServerRuntime);
		self.contribute(
			Http,
			artideckProxy(() => runtime.value),
		);
	});

	contribute(host, roamArtideckPlugin.id("bridge"), (self) => {
		const runtime = self.registry(ServerRuntime);
		const rt = runtime.value;
		self.onLive(async (ctx) => {
			try {
				await publishConnection(rt, token, ctx.abortSignal);
			} catch {
				// The next generation writes the connection file again.
			}
		});
		self.contribute(Http, {
			routes: {
				[`POST ${INTEGRATION_ROUTE}`]: {
					crossSite: true,
					handler: (request, ctx) => handleIntegration(request, ctx, rt, token),
				},
			},
		});
	});
});
