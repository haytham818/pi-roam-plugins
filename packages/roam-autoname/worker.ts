// The roam-autoname worker facet: watches the main conversation's first person input through a Durable hook and
// generates a title with the configured model, and serves the worker-side regenerate request made by the manual menu
// action. The model is called through the held model provider's authorize and request code, with no secret crossing to
// the page or being kept.

import {
	type Admission,
	type Admit,
	allow,
	BACKGROUND_CONTEXT,
	type Context,
	type Ctx,
	constant,
	contribute,
	defineFacet,
	deny,
	invalid,
	type PiRoamPrincipal,
	type RegistryValue,
	reportError,
	type SessionId,
	until,
	uuidv7,
} from "@earendil-works/pi-roam/v1";
import {
	type ConversationKey,
	conversationId,
	inputAuthor,
	type ModelChoice,
	saidParts,
} from "@earendil-works/pi-roam/v1/harness";
import { ModelProvider, SessionModels } from "@earendil-works/pi-roam/v1/providers";
import {
	type Api,
	type AssistantMessage,
	defineExtension,
	type EntryRecord,
	GenerationTask,
	hook,
	type Model,
	normalizeContext,
	type Provider,
	WorkerBusy,
	WorkerRuntime,
} from "@earendil-works/pi-roam/v1/worker";
import {
	HarnessPlugins,
	type InterfaceHeld,
	type OpenHarness,
	SessionHarness,
	type SessionSettings,
	SessionSettings as SessionSettingsRegistry,
	thingHarness,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { ModelProviderCode } from "@earendil-works/pi-roam/v1/worker/providers";
import { AutoNameSession, AutoNameWorker, type RenameAnswer } from "./contract.ts";
import { messages } from "./messages.ts";
import { roamAutoNamePlugin } from "./plugin.ts";

type Held = InterfaceHeld<typeof ModelProvider>;

const SERVER: Admission<Record<never, never>> = allow({});
const NOT_SERVER: Admission<never> = deny("roam-autoname: this worker object takes the server only");

/** The worker's regenerate object: admitted to the server, which decided whom it acts for. */
const serverOnly: Admit<typeof AutoNameWorker, PiRoamPrincipal> = (_params, principal) =>
	constant(principal.kind === "server" ? SERVER : NOT_SERVER);

/** A model's generated title, cleaned up: the first non-empty line, no surrounding quotes, at most 100 characters. */
export function cleanTitle(raw: string): string {
	const line = raw
		.replace(/\r\n?/g, "\n")
		.split("\n")
		.map((part) => part.trim())
		.find((part) => part.length > 0);
	if (line === undefined) return "";
	let title = line
		.replace(/^(?:title|标题)\s*[:：]\s*/iu, "")
		.replace(/^["'“”‘’「」『』《》]+|["'“”‘’「」『』《》]+$/gu, "")
		.replace(/^#+\s*/u, "")
		.replace(/\s+/g, " ")
		.trim();
	if (title.length > 100) {
		const end = /[\uD800-\uDBFF]/.test(title[99] ?? "") ? 99 : 100;
		title = title.slice(0, end).trimEnd();
	}
	return title;
}

/** The said text of an input entry (its user message's said block). */
function saidOf(entry: EntryRecord): string {
	const content = entry.model?.[0]?.content;
	if (content === undefined || typeof content === "string") return "";
	return saidParts<{ readonly type: string; readonly text?: string }>(content, entry)[0]?.text ?? "";
}

/** Text of one assistant message's content, only its text blocks. */
function assistantText(content: unknown): string {
	if (typeof content === "string") return content.trim();
	if (!Array.isArray(content)) return "";
	return content
		.filter(
			(part): part is { readonly type: "text"; readonly text: string } =>
				typeof part === "object" &&
				part !== null &&
				(part as { type?: unknown }).type === "text" &&
				typeof (part as { text?: unknown }).text === "string",
		)
		.map((part) => part.text.trim())
		.filter((text) => text.length > 0)
		.join(" ");
}

/** One entry as a line of the transcript the title model reads. */
function lineOf(entry: EntryRecord): string | undefined {
	if (inputAuthor(entry) !== undefined) {
		const said = saidOf(entry).trim();
		return said.length === 0 ? undefined : `User: ${said}`;
	}
	const messages = entry.model as readonly { readonly role?: string; readonly content?: unknown }[] | undefined;
	if (!Array.isArray(messages)) return undefined;
	const assistant = messages
		.filter((message) => message.role === "assistant")
		.map((message) => assistantText(message.content))
		.filter((text) => text.length > 0);
	return assistant.length === 0 ? undefined : `Assistant: ${assistant.join(" ")}`;
}

/** Keeps a long transcript to a useful head and tail. */
function bounded(transcript: string, max = 8000): string {
	if (transcript.length <= max) return transcript;
	const head = 1500;
	const tail = max - head - 5;
	return `${transcript.slice(0, head)}\n…\n${transcript.slice(transcript.length - tail)}`;
}

function redact(text: string, secrets: readonly string[]): string {
	let safe = text;
	for (const secret of secrets) {
		if (secret.length >= 4) safe = safe.replaceAll(secret, "[redacted]");
	}
	return safe;
}

function promptFor(transcript: string): string {
	return (
		"You name conversations. Read the conversation below and reply with a short title for it in the same language. " +
		"Use 2 to 6 words where natural, no quotes, no trailing punctuation, and no explanation. Reply with the title only.\n\n" +
		transcript
	);
}

/** The first-message transcript handed to the title model. */
function promptSeed(said: string): string {
	const text = said.trim();
	return `User: ${text.length > 2000 ? text.slice(0, 2000) : text}`;
}

export default defineFacet((host, facet) => {
	let heldProviders = new Map<string, Held>();
	let providerCode:
		| {
				readonly value: ReadonlyMap<string, { readonly value: { readonly load: () => Promise<Provider> } }>;
		  }
		| undefined;
	let runtime: { readonly value: WorkerRuntime } | undefined;
	let session: SessionId | undefined;
	let settings: RegistryValue<SessionSettings | undefined | null> | undefined;
	let harness: RegistryValue<OpenHarness | undefined> | undefined;
	let busy: { value: number; set(value: number): void } | undefined;
	let autoChecked = false;
	let checking = false;

	thingHarness(facet, ModelProvider, (things) => {
		const next = new Map<string, Held>();
		for (const thing of things) next.set(thing.thing, thing);
		heldProviders = next;
		return {};
	});

	/** Runs `work` with the worker kept alive, reporting its failure. */
	const keepingAlive = (work: () => Promise<void>): void => {
		const counts = busy;
		if (counts === undefined) {
			void work().catch((error: unknown) => {
				reportError("roam-autoname: generating a conversation name", error, BACKGROUND_CONTEXT);
			});
			return;
		}
		counts.set(counts.value + 1);
		void work()
			.catch((error: unknown) => {
				reportError("roam-autoname: generating a conversation name", error, BACKGROUND_CONTEXT);
			})
			.finally(() => {
				counts.set(counts.value - 1);
			});
	};

	/** Asks the configured model for a name over `transcript`, through the held model provider. */
	const generate = async (root: Ctx<PiRoamPrincipal>, choice: ModelChoice, transcript: string): Promise<string> => {
		if (session === undefined) {
			throw invalid("args", "roam-autoname: this worker has no session", {
				message: messages.message("notReady"),
			});
		}
		const held = heldProviders.get(choice.provider);
		if (held === undefined || !held.granted.has("use")) {
			throw invalid("args", `roam-autoname: model provider ${choice.provider} is not available here`, {
				message: messages.message("modelUnavailable"),
			});
		}
		const entry = providerCode?.value.get(held.kind)?.value;
		if (entry === undefined) {
			throw invalid("args", `roam-autoname: no request code for provider kind ${held.kind}`, {
				message: messages.message("modelUnavailable"),
			});
		}
		const provider: Provider = await entry.load();
		const models = await root.get(SessionModels, { workspace: session, agents: "own" });
		let definition: unknown;
		let auth: Awaited<ReturnType<NonNullable<Held["ref"]["authorize"]>>>;
		try {
			definition = await models.definition!({ provider: choice.provider, model: choice.model }, root);
			const authorize = held.ref.authorize;
			if (authorize === undefined) {
				throw invalid("args", `roam-autoname: model provider ${choice.provider} cannot be used here`, {
					message: messages.message("modelUnavailable"),
				});
			}
			try {
				auth = await authorize!({}, root);
			} catch (error) {
				if ((error as { readonly code?: unknown }).code === "pi.providers.needs-model") {
					throw invalid("args", "roam-autoname: this model provider has a custom configuration", {
						message: messages.message("providerConfigured"),
					});
				}
				throw error;
			}
		} finally {
			models.release();
		}
		if (definition === null || typeof definition !== "object") {
			throw invalid("args", "roam-autoname: the model has no definition", {
				message: messages.message("modelUnavailable"),
			});
		}
		const def = definition as Record<string, unknown>;
		const model = {
			...def,
			provider: provider.id,
			...(auth.auth.baseUrl === undefined ? {} : { baseUrl: auth.auth.baseUrl }),
		} as unknown as Model<Api>;
		const signal = AbortSignal.any([
			AbortSignal.timeout(45_000),
			...(root.abortSignal === undefined ? [] : [root.abortSignal]),
		]);
		const secrets = [
			...(auth.auth.apiKey === undefined ? [] : [auth.auth.apiKey]),
			...Object.values(auth.auth.headers ?? {}).filter((value): value is string => typeof value === "string"),
		];
		let message: AssistantMessage;
		try {
			const stream = provider.streamSimple(
				model,
				normalizeContext({
					messages: [{ role: "user", content: promptFor(transcript), timestamp: Date.now() }],
				}),
				{
					apiKey: auth.auth.apiKey,
					headers: auth.auth.headers as never,
					env: auth.env,
					signal,
					maxTokens: 2048,
					sessionId: uuidv7(),
					identity: { client: "pi-roam" },
					...(choice.thinking === "off" ? {} : { reasoning: choice.thinking as never }),
				},
			);
			message = await stream.result();
		} catch (error) {
			const detail = redact(error instanceof Error ? error.message : String(error), secrets);
			throw invalid("args", `roam-autoname: the model request failed: ${detail}`, {
				message: messages.message("modelFailed", detail.slice(0, 240)),
			});
		}
		if (message.stopReason === "error" || message.stopReason === "aborted") {
			const detail = redact(message.errorMessage ?? message.stopReason, secrets);
			throw invalid("args", `roam-autoname: the model request failed: ${detail}`, {
				message: messages.message("modelFailed", detail.slice(0, 240)),
			});
		}
		const raw = message.content
			.filter((part): part is { readonly type: "text"; readonly text: string } => part.type === "text")
			.map((part) => part.text)
			.join(" ");
		const title = cleanTitle(raw);
		if (title.length === 0) {
			throw invalid("args", "roam-autoname: the model returned an empty title", {
				message: messages.message("emptyTitle"),
			});
		}
		return title;
	};

	/** The main conversation's transcript, as lines for the title model. */
	const transcriptOf = async (open: OpenHarness, main: ConversationKey): Promise<string> => {
		const conversation = await open.durable.conversation(conversationId(main), BACKGROUND_CONTEXT);
		if (conversation === undefined) return "";
		const lines: string[] = [];
		let cursor: Parameters<typeof conversation.entries>[2];
		for (let pages = 0; pages < 30; pages++) {
			const page = await conversation.entries({ order: "ascending" }, 100, cursor, BACKGROUND_CONTEXT);
			for (const entry of page.items) {
				const line = lineOf(entry);
				if (line !== undefined) lines.push(line);
			}
			cursor = page.next;
			if (cursor === undefined) break;
		}
		return bounded(lines.join("\n"));
	};

	const regenerate = async (root: Ctx<PiRoamPrincipal>): Promise<RenameAnswer> => {
		if (session === undefined) {
			throw invalid("args", "roam-autoname: this worker has no session", {
				message: messages.message("notReady"),
			});
		}
		const server = await root.get(AutoNameSession, { session });
		try {
			const model = await server.configuration({}, root);
			if (model === null) {
				throw invalid("args", "roam-autoname: no model is configured", {
					message: messages.message("noModel"),
				});
			}
			const open = await until(harness!, (value) => value !== undefined && !value.closing, root);
			const known = await until(settings!, (value) => value?.known === true, root);
			if (known === undefined || known === null || !known.known) {
				throw invalid("args", "roam-autoname: this session has ended", {
					message: messages.message("renameFailed"),
				});
			}
			const transcript = await transcriptOf(open!, known.main);
			if (transcript.trim().length === 0) {
				throw invalid("args", "roam-autoname: this conversation has no text to name", {
					message: messages.message("renameFailed"),
				});
			}
			const name = await generate(root, model, transcript);
			return await server.apply({ name, source: "manual" }, root);
		} finally {
			server.release();
		}
	};

	/** Names the session from its first person input, once per session. */
	const autoName = async (said: string, initial: Context): Promise<void> => {
		const rt = runtime;
		const id = session;
		if (rt === undefined || id === undefined) return;
		await rt.value.host.root(async (root) => {
			const server = await root.get(AutoNameSession, { session: id });
			try {
				const claim = await server.claimAuto({}, root);
				if (!claim.first || claim.model === null) return;
				const name = await generate(root, claim.model, promptSeed(said));
				await server.apply({ name, source: "auto" }, root);
			} finally {
				server.release();
			}
		}, initial);
	};

	facet.contribute(HarnessPlugins, [
		defineExtension({
			name: roamAutoNamePlugin.id("auto-name"),
			hooks: [
				hook(GenerationTask, {
					beforeRequest: async (_request, api, context) => {
						if (autoChecked || checking) return;
						const known = settings?.value;
						if (known === undefined || known === null || !known.known) return;
						if (api.conversationId !== conversationId(known.main)) return;
						checking = true;
						try {
							// Only the first input of the main conversation decides: auto naming runs when a person sent it,
							// and is checked off for good when another author (such as a coordinator starting the thread) did.
							let cursor: Parameters<typeof api.entries>[2];
							let first: { readonly kind: string; readonly said: string } | undefined;
							for (let pages = 0; pages < 5 && first === undefined; pages++) {
								const page = await api.entries({ order: "ascending" }, 50, cursor, context);
								for (const entry of page.items) {
									const author = inputAuthor(entry);
									if (author === undefined) continue;
									first = { kind: author.kind, said: saidOf(entry) };
									break;
								}
								cursor = page.next;
								if (cursor === undefined) break;
							}
							if (first === undefined) return;
							autoChecked = true;
							if (first.kind !== "person") return;
							const said = first.said;
							keepingAlive(() => autoName(said, BACKGROUND_CONTEXT));
						} catch (error) {
							reportError("roam-autoname: reading the first message", error, BACKGROUND_CONTEXT);
						} finally {
							checking = false;
						}
					},
				}),
			],
		}),
	]);

	host.serve(
		AutoNameWorker,
		(_params, _principal, _admitted, self) => {
			const worker = self.registry(WorkerRuntime);
			return {
				regenerate: async (_args, ctx) => worker.value.host.root(regenerate, ctx),
			};
		},
		{ admit: serverOnly },
	);

	contribute(host, roamAutoNamePlugin.id("state"), (self) => {
		runtime = self.registry(WorkerRuntime);
		session = runtime.value.session;
		harness = self.registry(SessionHarness);
		settings = self.registry(SessionSettingsRegistry);
		providerCode = self.registry(ModelProviderCode);
		const counts = self.writable(0);
		busy = counts;
		self.contribute(WorkerBusy, counts);
	});
});
