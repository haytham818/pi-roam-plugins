// The questionnaire's form on the page: each question's control (multi checkboxes, a single choice by radio, written
// answers), the optional "Other" written answer, one submit that sends every answer together, the invalid-answer
// message, Decline, and a settled request's read-only answers.

import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import type { Static } from "@earendil-works/pi-roam/v1";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import type { RequestFormProps } from "@earendil-works/pi-roam/v1/web";
import { componentOf, ErrorLine } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";
import { useState } from "react";
import { AskForm } from "../ask-form.tsx";
import type { AskRequest } from "../contract.ts";

const WORKSPACE = ids.workspace("w1");
const REQUEST = "req-1" as RequestFormProps<never, never>["request"];

type Props = RequestFormProps<Static<typeof AskRequest.input>, Static<typeof AskRequest.answer>>;

let page: PageStandIns;
let answered: unknown[];
let declined: boolean;

/** The form with the draft kept as the request's card keeps it: `setDraft` re-renders with the new value. */
function Harness({ base }: { readonly base: Props }) {
	const [draft, setDraft] = useState<Props["draft"]>(base.draft);
	return <AskForm {...base} draft={draft} setDraft={setDraft} />;
}

function props(overrides: Partial<Props> = {}): Props {
	return {
		request: REQUEST,
		workspace: WORKSPACE,
		place: "Global",
		openSheet: () => {},
		input: {
			questions: [
				{ id: "topics", prompt: "Which topics?", kind: "multi", options: ["A", "B", "C"] },
				{ id: "pick", prompt: "Pick one", kind: "choice", options: ["X", "Y"], allowOther: true },
				{ id: "note", prompt: "Anything else?", kind: "text", required: false },
			],
		},
		why: "To tune the answer",
		asker: "Agent",
		mine: null,
		progress: { answered: 0, declined: 0, of: 1 },
		compact: false,
		status: "open",
		canAnswer: true,
		pending: false,
		failed: false,
		refreshing: false,
		draft: undefined,
		setDraft: () => {},
		answer: async (value) => {
			answered.push(value);
		},
		decline: async () => {
			declined = true;
		},
		...overrides,
	};
}

beforeEach(async () => {
	answered = [];
	declined = false;
	page = await pageStandIns(
		{
			// The things plugin's error line, drawn as plain text so the test reads its message.
			components: [componentOf(ErrorLine, ({ text }) => (text === undefined ? null : <p role="alert">{text}</p>))],
			serve: [],
		},
		context,
	);
});
afterEach(() => page.close(context));

it("submits checkboxes, a single choice and written text together, in the questions' order", async () => {
	page.render(<Harness base={props()} />);
	await page.screen.findByLabelText("Anything else?");
	await page.user.click(page.screen.getByRole("checkbox", { name: "A" }));
	await page.user.click(page.screen.getByRole("checkbox", { name: "C" }));
	await page.user.click(page.screen.getByRole("radio", { name: "Y" }));
	await page.user.type(page.screen.getByLabelText("Anything else?"), "Be brief");
	await page.user.click(page.screen.getByRole("button", { name: "Send answers" }));
	await waitFor(() => assert.equal(answered.length, 1));
	assert.deepEqual(answered[0], {
		answers: [
			{ id: "topics", choices: ["A", "C"] },
			{ id: "pick", choices: ["Y"] },
			{ id: "note", text: "Be brief" },
		],
	});
});

it("refuses a submit with a required question empty, then sends the person's own answer in text", async () => {
	page.render(<Harness base={props()} />);
	await page.screen.findByLabelText("Anything else?");
	await page.user.click(page.screen.getByRole("button", { name: "Send answers" }));
	await page.screen.findByText("Answer the required questions first.");
	assert.equal(answered.length, 0, "nothing is sent while a required question is empty");
	await page.user.click(page.screen.getByRole("checkbox", { name: "A" }));
	await page.user.click(page.screen.getByRole("radio", { name: "Other…" }));
	const other = await page.screen.findByLabelText("Write your answer");
	await page.user.type(other, "Zed");
	await page.user.click(page.screen.getByRole("button", { name: "Send answers" }));
	await waitFor(() => assert.equal(answered.length, 1));
	assert.deepEqual(answered[0], {
		answers: [{ id: "topics", choices: ["A"] }, { id: "pick", text: "Zed" }, { id: "note" }],
	});
});

it("declines on Decline and shows the person's answers once settled", async () => {
	page.render(<Harness base={props()} />);
	await page.screen.findByLabelText("Anything else?");
	await page.user.click(page.screen.getByRole("button", { name: "Decline" }));
	await waitFor(() => assert.equal(declined, true));
	page.close(context);
	page = await pageStandIns(
		{
			components: [componentOf(ErrorLine, ({ text }) => (text === undefined ? null : <p role="alert">{text}</p>))],
			serve: [],
		},
		context,
	);
	page.render(
		<Harness
			base={props({
				status: "resolved",
				canAnswer: false,
				mine: {
					answers: [{ id: "topics", choices: ["A", "C"] }, { id: "pick", text: "Zed" }, { id: "note" }],
				},
			})}
		/>,
	);
	await page.screen.findByText("Which topics?: A, C");
	await page.screen.findByText("Pick one: Zed");
	await page.screen.findByText("Anything else?: No answer");
	assert.equal(page.screen.queryByRole("button", { name: "Send answers" }), null, "no submit once settled");
});
