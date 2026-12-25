// The roam-ask worker facet: the agents' `ask` tool behind code mode under the question namespace, each while its
// switch in the ask tools kind is on, the gate that raises the questionnaire request from the call and parks it until
// a person answers (or the timeout passes), the gate that blocks Pi's built-in ask tool while the owner blocked it in
// Settings, and the prompt section saying when to ask several questions at once, offer several choices, or take a
// written answer.

import {
	arr,
	type Context,
	checkValue,
	contribute,
	defineFacet,
	described,
	int,
	invalid,
	obj,
	opt,
	PersonId,
	type RequestId,
	type SessionId,
	SessionRequestWrites,
	str,
} from "@earendil-works/pi-roam/v1";
import {
	chord,
	defineExtension,
	hook,
	RequestSettled,
	raiseAsAgents,
	section,
	ToolTask,
	WorkerRuntime,
	withRequestInvocation,
} from "@earendil-works/pi-roam/v1/worker";
import {
	answered,
	defineTool,
	HarnessPlugins,
	switchedTools,
	switchesTools,
} from "@earendil-works/pi-roam/v1/worker/harness";
import {
	ASK_NAMESPACE,
	ASK_SWITCHES,
	ASK_TOOL,
	AskConfig,
	AskFormAnswer,
	AskFormInput,
	AskQuestion,
	AskRequest,
	AskToolsKind,
	answerProblem,
	BUILTIN_ASK_TOOL,
	checkQuestions,
	DEFAULT_TIMEOUT_SECONDS,
	MAX_QUESTIONS,
	MAX_TIMEOUT_SECONDS,
	MIN_TIMEOUT_SECONDS,
	PROMPT_MAX,
} from "./contract.ts";
import { roamAskPlugin } from "./plugin.ts";

/** What the model is told about asking (English: prompts are never translated). */
const ASK_TEXT =
	`Ask one or more questions at once with the \`${ASK_NAMESPACE}\` tools (\`api("${ASK_NAMESPACE}")\`): ` +
	`\`${ASK_TOOL}({ questions, why?, timeoutSeconds? })\` shows a form with all the questions in the conversation's ` +
	"card and the person's Inbox, waits for a person in this session to answer, and returns `{ answers }` in the same " +
	"order as `questions`. Each question is `{ prompt, kind?, options?, allowOther?, required?, multiline?, min?, " +
	'max?, id? }`: `kind: "text"` (the default without `options`) takes a written answer in `text` (`multiline: true` ' +
	'for a longer one); `kind: "choice"` takes one of `options`, in `choices`; `kind: "multi"` takes any number of ' +
	"`options`, in `choices`, within `min` and `max`; `allowOther: true` lets the person write their own answer in " +
	"`text` instead of, or besides, the options. Set `required: false` for a question the person may leave empty. An " +
	"`id` on a question is echoed in its answer. Omit `timeoutSeconds` unless needed (10 minutes by default; after it " +
	"the request closes and the call fails). Keep the built-in `pi__things__workspace__ask` for one quick question " +
	"when you want to keep working while the person answers: this tool waits for the answers instead.";

/** The prompt section while the owner blocks Pi's built-in ask tool: the same, without offering the built-in tool. */
const ASK_TEXT_BLOCKED =
	`Ask one or more questions at once with the \`${ASK_NAMESPACE}\` tools (\`api("${ASK_NAMESPACE}")\`): ` +
	`\`${ASK_TOOL}({ questions, why?, timeoutSeconds? })\` shows a form with all the questions in the conversation's ` +
	"card and the person's Inbox, waits for a person in this session to answer, and returns `{ answers }` in the same " +
	"order as `questions`. Each question is `{ prompt, kind?, options?, allowOther?, required?, multiline?, min?, " +
	'max?, id? }`: `kind: "text"` (the default without `options`) takes a written answer in `text` (`multiline: true` ' +
	'for a longer one); `kind: "choice"` takes one of `options`, in `choices`; `kind: "multi"` takes any number of ' +
	"`options`, in `choices`, within `min` and `max`; `allowOther: true` lets the person write their own answer in " +
	"`text` instead of, or besides, the options. Set `required: false` for a question the person may leave empty. An " +
	"`id` on a question is echoed in its answer. Omit `timeoutSeconds` unless needed (10 minutes by default; after it " +
	"the request closes and the call fails). The built-in ask tool is disabled here: ask with this tool only.";

/** The namespace's one line in every request (`api()`'s description). */
const ASK_DESCRIPTION =
	"Questions for the people in this session: ask several at once with choices or written answers.";

/** The ask tools kind's own namespace line (its make, config and switch tools). */
const TOOLS_DESCRIPTION = "Ask tools: make, read and switch a session's ask tools.";

/** What the model reads when a call to the built-in ask tool is blocked. */
const BUILTIN_BLOCKED_TEXT = `roam-ask: the built-in ask tool is disabled here. Ask with \`${ASK_TOOL}\` (\`api("${ASK_NAMESPACE}")\`) instead.`;

const INSTRUCTIONS =
	"ask blocks this call until a person in the session answers the questions, declines, or the timeout passes; the " +
	"answer comes back as `{ answers: [{ id?, choices?, text? }] }`, one item per question in order. Ask several " +
	"related questions in one call instead of many calls. Write every `prompt` in the person's language, keep choices " +
	'short and distinct, and prefer `kind: "choice"` or `"multi"` with `allowOther: true` when the likely answers ' +
	'are known; use `kind: "text"` for open questions. If the call fails because the person declined or the wait ' +
	"timed out, continue without the answer (or ask again later): do not loop asking the same thing.";

/** A raised request kept in the call's task, so a wake finds the same questions. */
type Asked = { readonly request: RequestId; readonly deadline: number };

/** The memo key of `Asked` in the calling task. */
const ASKED = roamAskPlugin.id("asked");

/** The timeout given by a call, bounded, or the default. */
function timeoutSecondsOf(args: Record<string, unknown>): number {
	const value = args.timeoutSeconds;
	if (typeof value === "number" && Number.isFinite(value)) {
		const rounded = Math.round(value);
		if (rounded >= MIN_TIMEOUT_SECONDS && rounded <= MAX_TIMEOUT_SECONDS) return rounded;
	}
	return DEFAULT_TIMEOUT_SECONDS;
}

/** Why an ask did not give answers, in words the model reads. */
function refusalText(status: "closed" | "declined" | "expired" | "resolved" | string): string {
	switch (status) {
		case "declined":
			return "roam-ask: the person declined to answer the questions.";
		case "expired":
			return "roam-ask: the questions expired before they were answered.";
		case "closed":
			return "roam-ask: the questions were closed before they were answered.";
		default:
			return `roam-ask: the questions ended without an answer (${status}).`;
	}
}

/** The questions a call asks, checked against the schema and the rules before a request is raised for them. */
function questionsOf(args: Record<string, unknown>): AskFormInput["questions"] {
	const raw = args.questions;
	if (!Array.isArray(raw) || raw.length === 0)
		throw invalid("args", "roam-ask: `questions` is a list of at least one question object");
	const input = { questions: raw };
	const problem = checkValue(AskFormInput, input);
	if (problem !== undefined) throw invalid("args", `roam-ask: the questions do not fit: ${problem}`);
	const checked = input as AskFormInput;
	checkQuestions(checked.questions);
	return checked.questions;
}

/** Whether the owner blocked Pi's built-in ask tool here (`AskConfig`); a failed read lets the call through. */
async function blocksBuiltinAsk(session: SessionId, context: Context): Promise<boolean> {
	try {
		return await chord(async (ctx) => (await ctx.get(AskConfig, { session })).blocksBuiltinAsk({}, ctx), context);
	} catch {
		context.abortSignal?.throwIfAborted();
		return false;
	}
}

/** The gate on the `ask` tool: raises the request, parks the call and wakes on settlement or timeout; also blocks
 * calls to Pi's built-in ask tool while the owner blocked it in Settings. */
function askGate(session: SessionId) {
	return hook(ToolTask, {
		beforeTool: async (call, api, context) => {
			if (call.name === BUILTIN_ASK_TOOL) {
				return (await blocksBuiltinAsk(session, context)) ? { block: BUILTIN_BLOCKED_TEXT } : undefined;
			}
			if (call.name !== ASK_TOOL) return undefined;
			const asked = await api.memo<Asked>(ASKED, context);
			if (asked !== undefined) {
				const settled = await api.readSignal(RequestSettled, asked.request, context);
				if (settled?.kind === "value") {
					if (settled.value.status === "resolved") return undefined;
					return { block: refusalText(settled.value.status) };
				}
			}
			const now = api.now();
			if (asked !== undefined && now >= asked.deadline) {
				// The wait is over: close the request so the person is not asked about a call that already failed.
				let status: string | undefined;
				try {
					const receipt = await chord(
						async (ctx) =>
							(await ctx.get(SessionRequestWrites, { session })).withdraw({ request: asked.request }, ctx),
						context,
					);
					status = receipt.status;
				} catch {
					// Gone or already settled: the settlement (if any) was read above.
				}
				if (status === "resolved") return undefined;
				const seconds = timeoutSecondsOf(call.arguments);
				return {
					block: `roam-ask: timed out after ${seconds} seconds waiting for the answers; the questions were closed.`,
				};
			}
			const questions = questionsOf(call.arguments);
			const why = typeof call.arguments.why === "string" ? call.arguments.why : "";
			const to = Array.isArray(call.arguments.to)
				? call.arguments.to.filter((person): person is PersonId => typeof person === "string")
				: undefined;
			const timeoutSeconds = timeoutSecondsOf(call.arguments);
			const deadline = asked?.deadline ?? now + timeoutSeconds * 1000;
			const gated = { conversationId: api.conversationId, callId: call.id, taskId: api.taskId };
			let receipt: Awaited<ReturnType<typeof raiseAsAgents>>;
			try {
				receipt = await raiseAsAgents(
					AskRequest,
					{
						input: { questions },
						why,
						...(to !== undefined && to.length > 0 ? { to } : {}),
					},
					withRequestInvocation(gated, context),
				);
			} catch (error) {
				if (asked !== undefined) {
					return { sleep: { until: deadline, signals: [RequestSettled.key(asked.request)] } };
				}
				throw error;
			}
			const request = asked?.request ?? receipt.request;
			if (asked === undefined) await api.memo<Asked>(ASKED, { request, deadline }, context);
			if (receipt.status !== "open" && receipt.status !== "resolved") {
				return { block: refusalText(receipt.status) };
			}
			return { sleep: { until: deadline, signals: [RequestSettled.key(request)] } };
		},
	});
}

function askTool() {
	return defineTool({
		name: ASK_TOOL,
		description:
			"Asks people in this session one or more questions at once and waits for a person's answers. Each question " +
			'is `{ prompt, kind?, options?, allowOther?, required?, multiline?, min?, max?, id? }`: `kind: "text"` ' +
			'(default without `options`) takes a written answer in `text`; `kind: "choice"` takes one of `options` in ' +
			'`choices`; `kind: "multi"` takes any number of `options` in `choices`; `allowOther: true` lets the person ' +
			"write their own answer in `text`. The call parks until the person submits the form in the conversation's " +
			"card (or the person's Inbox), declines, or `timeoutSeconds` (default 600) passes; then the request closes " +
			"and the call fails. Answers `{ answers: [{ id?, choices?, text? }] }`, one per question in order.",
		parameters: obj({
			questions: described(
				arr(AskQuestion, { min: 1, max: MAX_QUESTIONS }),
				`The questions, in order (at most ${MAX_QUESTIONS}). Each has a \`prompt\` (at most ${PROMPT_MAX} ` +
					'characters); `kind` is "text", "choice" or "multi"; choice and multi questions list `options`.',
			),
			why: opt(described(str({ max: 4000 }), "Context that helps the person understand why you are asking.")),
			to: opt(
				described(arr(PersonId), "Eligible people in this session to ask. Omit to use the session's recipients."),
			),
			timeoutSeconds: opt(
				described(
					int({ min: MIN_TIMEOUT_SECONDS, max: MAX_TIMEOUT_SECONDS }),
					`How long to wait for the answers, in seconds (default ${DEFAULT_TIMEOUT_SECONDS}); when it passes ` +
						"the questions are closed and the call fails.",
				),
			),
		}),
		structuredOutputSchema: AskFormAnswer,
		execute: async (args, api, context) => {
			const asked = await api.memo<Asked>(ASKED, context);
			if (asked === undefined) throw new Error("roam-ask: the questions were not raised");
			const settled = await api.readSignal(RequestSettled, asked.request, context);
			if (settled?.kind !== "value" || settled.value.status !== "resolved") {
				throw new Error("roam-ask: the questions were not answered");
			}
			const result = settled.value.result;
			if (checkValue(AskFormAnswer, result) !== undefined) {
				throw new Error("roam-ask: the answer is missing");
			}
			const answer = result as AskFormAnswer;
			if (answerProblem({ questions: args.questions }, answer) !== undefined) {
				throw new Error("roam-ask: the answer does not fit the questions");
			}
			return answered(answer);
		},
	});
}

export default defineFacet((host) => {
	// A registry is read from a host-lifetime object's `self`, not the facet's setup.
	contribute(host, roamAskPlugin.id("agent"), (self) => {
		const session = self.registry(WorkerRuntime).value.session;
		switchedTools(self, AskToolsKind, [askTool()], {
			name: ASK_NAMESPACE,
			description: ASK_DESCRIPTION,
			instructions: INSTRUCTIONS,
		});
		switchesTools(self, AskToolsKind, {
			description: TOOLS_DESCRIPTION,
			names: ASK_SWITCHES,
			seed: "Ask tools",
		});
		self.contribute(HarnessPlugins, [
			defineExtension({
				name: roamAskPlugin.id("agent"),
				hooks: [askGate(session)],
				sections: [
					section("roam-ask", async (_input, context) =>
						(await blocksBuiltinAsk(session, context)) ? ASK_TEXT_BLOCKED : ASK_TEXT,
					),
				],
			}),
		]);
	});
});
