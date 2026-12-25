// The roam-ask public contract: the questionnaire request agents raise to ask a person one or more questions at once
// (written answers, one option or several), the ask tools kind that carries the agents' tool under its agent form,
// the settings the owner's Settings part reads and changes, the schemas the form submits and the tool returns, and
// the checks both the tool and the request make of a question and its answer.

import {
	admin,
	agentTool,
	arr,
	bool,
	EpochMs,
	first,
	int,
	invalid,
	method,
	obj,
	oneOf,
	opt,
	participant,
	Server,
	SessionId,
	type Static,
	str,
	Workspace,
} from "@earendil-works/pi-roam/v1";
import { toolSwitches } from "@earendil-works/pi-roam/v1/harness";
import { messages } from "./messages.ts";
import { roamAskPlugin } from "./plugin.ts";

export { messages } from "./messages.ts";

/** The most questions one ask holds. */
export const MAX_QUESTIONS = 20;
/** The most options one question offers. */
export const MAX_OPTIONS = 20;
/** The longest question text. */
export const PROMPT_MAX = 1000;
/** The longest written answer (or "Other" answer). */
export const TEXT_MAX = 4000;
/** The longest option label. */
export const OPTION_MAX = 200;
/** The longest question id. */
export const ID_MAX = 40;
/** The default time the tool waits for the answers, in seconds. */
export const DEFAULT_TIMEOUT_SECONDS = 600;
/** The longest a single ask waits, in seconds. */
export const MAX_TIMEOUT_SECONDS = 86_400;
/** The shortest a single ask may wait, in seconds. */
export const MIN_TIMEOUT_SECONDS = 5;

/** How a question is answered: written text, one of its options, or several of them. */
export const AskQuestionType = oneOf("text", "choice", "multi");
export type AskQuestionType = Static<typeof AskQuestionType>;

/** One question of an ask. */
export const AskQuestion = obj({
	/** A short key the answer echoes, so the agent can match it (answers are also in the questions' order). */
	id: opt(str({ min: 1, max: ID_MAX })),
	/** What is asked. */
	prompt: str({ min: 1, max: PROMPT_MAX }),
	/** How it is answered: `text`, `choice` (one option) or `multi` (several). Without `options`, a `text` question. */
	kind: opt(AskQuestionType),
	/** The offered options of a `choice` or `multi` question. */
	options: opt(arr(str({ min: 1, max: OPTION_MAX }), { min: 1, max: MAX_OPTIONS })),
	/** `choice` or `multi`: let the person write their own answer in `text` (instead of, or besides, the options). */
	allowOther: opt(bool()),
	/** Whether an answer is needed (true unless set false). */
	required: opt(bool()),
	/** `text`: a longer, multi-line answer. */
	multiline: opt(bool()),
	/** `multi`: the fewest answers needed (at least 1 when required). */
	min: opt(int({ min: 0, max: MAX_OPTIONS })),
	/** `multi`: the most answers allowed (default: every option, plus "Other" when allowed). */
	max: opt(int({ min: 1, max: MAX_OPTIONS + 1 })),
});
export type AskQuestion = Static<typeof AskQuestion>;

/** The input of an ask request: the questions, in the order the form shows them. */
export const AskFormInput = obj({ questions: arr(AskQuestion, { min: 1, max: MAX_QUESTIONS }) });
export type AskFormInput = Static<typeof AskFormInput>;

/** One question's answer: the chosen options in `choices`; written text, or the "Other" answer, in `text`. */
export const AskAnswerItem = obj({
	id: opt(str({ min: 1, max: ID_MAX })),
	choices: opt(arr(str({ min: 1, max: OPTION_MAX }), { max: MAX_OPTIONS })),
	text: opt(str({ max: TEXT_MAX })),
});
export type AskAnswerItem = Static<typeof AskAnswerItem>;

/** What the person's form submits and the tool returns: one answer per question, in the questions' order. */
export const AskFormAnswer = obj({ answers: arr(AskAnswerItem, { min: 1, max: MAX_QUESTIONS }) });
export type AskFormAnswer = Static<typeof AskFormAnswer>;

/** A question's kind: `kind` when given, else `choice` when it lists options, else `text`. */
export function kindOf(question: AskQuestion): AskQuestionType {
	return question.kind ?? (question.options === undefined ? "text" : "choice");
}

/** The options a question offers, without repeats, in order. */
export function optionsOf(question: AskQuestion): string[] {
	return [...new Set(question.options ?? [])];
}

/** The fewest answers a `multi` question takes: `min`, at least 1 when required. */
export function minOf(question: AskQuestion): number {
	return Math.max(question.min ?? 0, question.required === false ? 0 : 1);
}

/** The most answers a `multi` question takes: `max`, else every option plus "Other" when allowed. */
export function maxOf(question: AskQuestion): number {
	const offered = (question.options?.length ?? 0) + (question.allowOther === true ? 1 : 0);
	return question.max ?? offered;
}

/** Why an answer does not fit its question: one of the codes below. */
export type AskProblem = "count" | "id" | "missing" | "tooFew" | "tooMany" | "notOffered" | "repeated" | "notAllowed";

/**
 * Checks the questions before they are raised (the tool's gate calls this after the schema check): ids are unique,
 * `choice` and `multi` questions list options, option labels are unique, and `multi` counts fit. Throws `invalid`
 * with a message the model reads.
 */
export function checkQuestions(questions: readonly AskQuestion[]): void {
	const ids = new Set<string>();
	questions.forEach((question, index) => {
		const at = `question ${index + 1}`;
		if (question.id !== undefined) {
			if (ids.has(question.id)) throw invalid("args", `roam-ask: ${at}: the id "${question.id}" is used twice`);
			ids.add(question.id);
		}
		const kind = kindOf(question);
		if (kind === "text") {
			if (question.options !== undefined)
				throw invalid("args", `roam-ask: ${at}: a text question takes no options (use kind "choice" or "multi")`);
			return;
		}
		const options = question.options;
		if (options === undefined || options.length === 0)
			throw invalid("args", `roam-ask: ${at}: a ${kind} question needs options`);
		if (new Set(options).size !== options.length) throw invalid("args", `roam-ask: ${at}: options repeat`);
		if (kind === "choice") {
			if (question.min !== undefined || question.max !== undefined)
				throw invalid("args", `roam-ask: ${at}: min and max are only for kind "multi"`);
			return;
		}
		const min = minOf(question);
		const max = maxOf(question);
		if (max > options.length + (question.allowOther === true ? 1 : 0))
			throw invalid("args", `roam-ask: ${at}: max ${max} is more than the answers offered`);
		if (max < min) throw invalid("args", `roam-ask: ${at}: max ${max} is below min ${min}`);
	});
}

/**
 * The first question whose answer does not fit, with the problem: one answer per question; the id echoed when the
 * question names one; `text` questions take written text only; `choice` and `multi` take offered options (no
 * repeats) and, only with `allowOther`, a written answer in `text`; required questions need an answer and `multi`
 * answers stay within `min` and `max`. Undefined when every answer fits.
 */
export function answerProblem(
	input: { readonly questions: readonly AskQuestion[] },
	answer: { readonly answers: readonly AskAnswerItem[] },
): { readonly index: number; readonly problem: AskProblem } | undefined {
	if (answer.answers.length !== input.questions.length)
		return { index: Math.min(answer.answers.length, input.questions.length), problem: "count" };
	for (let index = 0; index < input.questions.length; index++) {
		const question = input.questions[index]!;
		const item = answer.answers[index]!;
		if (question.id !== item.id) return { index, problem: "id" };
		const kind = kindOf(question);
		const required = question.required !== false;
		const text = item.text?.trim() ?? "";
		const choices = item.choices ?? [];
		if (kind === "text") {
			if (choices.length > 0) return { index, problem: "notAllowed" };
			if (required && text === "") return { index, problem: "missing" };
			continue;
		}
		const options = question.options ?? [];
		for (const choice of choices) if (!options.includes(choice)) return { index, problem: "notOffered" };
		if (new Set(choices).size !== choices.length) return { index, problem: "repeated" };
		if (text !== "" && question.allowOther !== true) return { index, problem: "notAllowed" };
		if (kind === "choice") {
			if (choices.length > 1) return { index, problem: "tooMany" };
			if (choices.length === 1 && text !== "") return { index, problem: "tooMany" };
			if (required && choices.length === 0 && text === "") return { index, problem: "missing" };
			continue;
		}
		const picked = choices.length + (text === "" ? 0 : 1);
		if (picked < minOf(question)) return { index, problem: "tooFew" };
		if (picked > maxOf(question)) return { index, problem: "tooMany" };
	}
	return undefined;
}

/** The text the card and Inbox row show above the form: the one prompt, or the first and how many there are. */
export function describeAsk({ questions }: AskFormInput): string {
	const first = questions[0];
	if (first === undefined) return "Questions";
	return questions.length === 1 ? first.prompt : `${first.prompt} … (${questions.length})`;
}

/**
 * The agents' questionnaire: one or more questions answered together by one person in the session (Participant or
 * above). Raised from the `ask` tool, which parks the call until the person answers (or the timeout passes and the
 * request closes). `notice: false`: its settlement carries the answer to the parked call (`RequestSettled`) instead
 * of placing a status entry that would start a turn of its own.
 */
export const AskRequest = roamAskPlugin.request("questions", {
	version: 1,
	input: AskFormInput,
	answer: AskFormAnswer,
	resolve: first(),
	answeredBy: { atLeast: participant },
	raisedBy: "agents",
	workerRaise: true,
	notice: false,
	title: messages.message("cardTitle"),
	describe: describeAsk,
	validateAnswer: (input, answer) => {
		const problem = answerProblem(input, answer);
		if (problem !== undefined)
			throw invalid(
				"args",
				`roam-ask: the answer does not fit the questions (${problem.problem} at question ${problem.index + 1})`,
			);
	},
	waiting: "Waiting for answers",
});

/** The ask tools' switches, in the order Settings shows them. */
export const ASK_SWITCHES = ["ask"] as const;

/**
 * The ask tools kind (`roam.ask.tools`, an agent tools kind): one switch per tool (`ask`), seeded in Pi as "Ask tools".
 * Its tools keep the namespace `roam__ask__question` (see worker.ts).
 */
export const AskToolsKind = roamAskPlugin.thing("tools", toolSwitches(ASK_SWITCHES, "Ask tools"));

/** The saved ask settings as the owner's Settings part shows them. */
export const AskSettings = obj({
	blockBuiltinAsk: bool(),
	updatedAt: EpochMs,
});
export type AskSettings = Static<typeof AskSettings>;

/** A settings change from the Settings part. */
export const SettingsChange = obj({ blockBuiltinAsk: bool() });
export type SettingsChange = Static<typeof SettingsChange>;

/** The settings part's server object, owner only. */
export const SettingsBoard = roamAskPlugin.remote("board", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	methods: {
		settings: method(obj({}), AskSettings),
		update: method(SettingsChange, AskSettings),
	},
});

/** What a session's worker asks the server about the ask settings. */
export const AskConfig = roamAskPlugin.remote("config", {
	version: 1,
	params: { session: SessionId },
	hostAddress: () => Server(),
	admission: obj({}),
	methods: {
		/** Whether the owner blocked Pi's built-in ask tool here. */
		blocksBuiltinAsk: method(obj({}), bool()),
	},
});

/**
 * The ask settings thing (kind `roam.ask.settings`): one seeded in Pi, visible to people at Admin. Its Settings part
 * blocks Pi's built-in ask tool so agents ask with Roam Ask's tool instead.
 */
export const AskSettingsKind = roamAskPlugin.thing("settings", {
	version: 1,
	seed: { name: "Ask", input: {} },
	input: obj({}),
	ticks: {
		view: { label: messages.message("tickView"), for: "people", atLeast: admin, gives: [] },
	},
});

/** The names of the tool the agents use, as installed under the kind's agent form. */
export const ASK_TOOL = "roam__ask__question__ask";

/** The kind's agent namespace (for the prompt and tests). */
export const ASK_NAMESPACE = "roam__ask__question";

/** The name of Pi's built-in ask tool the settings may block (`pi__things__workspace__ask`). */
export const BUILTIN_ASK_TOOL = agentTool(Workspace.name, "ask");
