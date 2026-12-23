// The questionnaire's checks without a server: what fits a question and its answer (written text, one option or
// several, the "Other" written answer, required and optional questions, min and max for multi) and what the tool's
// gate refuses before raising.

import assert from "node:assert/strict";
import { it } from "node:test";
import {
	type AskAnswerItem,
	type AskQuestion,
	answerProblem,
	checkQuestions,
	kindOf,
	maxOf,
	minOf,
} from "../contract.ts";

const ask = (questions: AskQuestion[]) => ({ questions });
const answer = (answers: AskAnswerItem[]) => ({ answers });

it("takes a question's kind from its options when it has none", () => {
	assert.equal(kindOf({ prompt: "Why?" }), "text");
	assert.equal(kindOf({ prompt: "Pick", options: ["A", "B"] }), "choice");
	assert.equal(kindOf({ prompt: "Pick some", kind: "multi", options: ["A", "B"] }), "multi");
});

it("accepts a mixed questionnaire and refuses questions that cannot be answered", () => {
	checkQuestions([
		{ id: "topics", prompt: "Which topics?", kind: "multi", options: ["A", "B"], allowOther: true, min: 1, max: 3 },
		{ id: "pick", prompt: "Pick one", kind: "choice", options: ["X", "Y"], allowOther: true },
		{ prompt: "Anything else?", multiline: true, required: false },
	]);
	assert.throws(() => checkQuestions([{ prompt: "Pick one", kind: "choice" }]), /needs options/);
	assert.throws(() => checkQuestions([{ prompt: "Pick one", kind: "multi", options: [] }]), /needs options/);
	assert.throws(
		() => checkQuestions([{ prompt: "Write", options: ["A"], kind: "text" }]),
		/text question takes no options/,
	);
	assert.throws(
		() =>
			checkQuestions([
				{ id: "one", prompt: "First" },
				{ id: "one", prompt: "Second" },
			]),
		/id "one" is used twice/,
	);
	assert.throws(() => checkQuestions([{ prompt: "Pick", options: ["A", "A"] }]), /options repeat/);
	assert.throws(() => checkQuestions([{ prompt: "Pick", kind: "multi", options: ["A", "B"], min: 3 }]), /below min/);
	assert.throws(() => checkQuestions([{ prompt: "Pick", kind: "multi", options: ["A"], max: 3 }]), /more than/);
	assert.throws(
		() => checkQuestions([{ prompt: "Pick", kind: "choice", options: ["A"], max: 1 }]),
		/only for kind "multi"/,
	);
});

it("computes a multi question's default counts", () => {
	assert.equal(minOf({ prompt: "Pick", kind: "multi", options: ["A", "B"] }), 1);
	assert.equal(minOf({ prompt: "Pick", kind: "multi", options: ["A", "B"], required: false }), 0);
	assert.equal(maxOf({ prompt: "Pick", kind: "multi", options: ["A", "B"] }), 2);
	assert.equal(maxOf({ prompt: "Pick", kind: "multi", options: ["A", "B"], allowOther: true }), 3);
	assert.equal(maxOf({ prompt: "Pick", kind: "multi", options: ["A", "B"], max: 1 }), 1);
});

it("accepts answers that fit: written, one option, several, the person's own answer", () => {
	const input = ask([
		{ id: "topics", prompt: "Which topics?", kind: "multi", options: ["A", "B", "C"], allowOther: true },
		{ id: "pick", prompt: "Pick one", kind: "choice", options: ["X", "Y"], allowOther: true },
		{ id: "note", prompt: "Anything else?", required: false },
	]);
	assert.equal(
		answerProblem(
			input,
			answer([
				{ id: "topics", choices: ["A", "C"] },
				{ id: "pick", choices: ["Y"] },
				{ id: "note", text: "Be brief" },
			]),
		),
		undefined,
	);
	assert.equal(
		answerProblem(
			input,
			answer([
				{ id: "topics", choices: ["B"], text: "D" },
				{ id: "pick", text: "Zed" },
				{ id: "note", text: "" },
			]),
		),
		undefined,
		"the optional question may stay empty and 'Other' carries written text",
	);
});

it("refuses answers that do not fit their questions", () => {
	const input = ask([
		{ id: "topics", prompt: "Which topics?", kind: "multi", options: ["A", "B", "C"] },
		{ id: "pick", prompt: "Pick one", kind: "choice", options: ["X", "Y"], allowOther: true },
		{ id: "note", prompt: "Anything else?" },
	]);
	const fit = (answers: AskAnswerItem[]) => answerProblem(input, answer(answers));
	assert.deepEqual(
		fit([
			{ id: "topics", choices: ["A"] },
			{ id: "pick", choices: ["X"] },
		]),
		{
			index: 2,
			problem: "count",
		},
	);
	assert.deepEqual(fit([{ id: "topics", choices: ["A"] }, { id: "pick", choices: ["X"] }, {}]), {
		index: 2,
		problem: "id",
	});
	assert.deepEqual(
		fit([
			{ id: "topics", choices: ["A"] },
			{ id: "pick", choices: ["X"] },
			{ id: "note", text: "   " },
		]),
		{ index: 2, problem: "missing" },
	);
	assert.deepEqual(
		fit([
			{ id: "topics", choices: ["A"] },
			{ id: "pick", choices: ["X"] },
			{ id: "note", text: "ok", choices: ["X"] },
		]),
		{ index: 2, problem: "notAllowed" },
	);
	assert.deepEqual(
		fit([
			{ id: "topics", choices: ["A"] },
			{ id: "pick", choices: ["Z"] },
			{ id: "note", text: "ok" },
		]),
		{ index: 1, problem: "notOffered" },
	);
	assert.deepEqual(
		fit([
			{ id: "topics", choices: ["A", "A"] },
			{ id: "pick", choices: ["X"] },
			{ id: "note", text: "ok" },
		]),
		{ index: 0, problem: "repeated" },
	);
	assert.deepEqual(
		fit([
			{ id: "topics", choices: ["A"] },
			{ id: "pick", choices: ["X", "Y"] },
			{ id: "note", text: "ok" },
		]),
		{ index: 1, problem: "tooMany" },
	);
	assert.deepEqual(
		fit([
			{ id: "topics", choices: ["A"] },
			{ id: "pick", choices: ["X"], text: "Zed" },
			{ id: "note", text: "ok" },
		]),
		{ index: 1, problem: "tooMany" },
	);
	assert.deepEqual(fit([{ id: "topics", choices: ["A"] }, { id: "pick" }, { id: "note", text: "ok" }]), {
		index: 1,
		problem: "missing",
	});
});

it("keeps multi counts within min and max, counting the person's own answer", () => {
	const input = ask([
		{ prompt: "Pick some", kind: "multi", options: ["A", "B", "C"], allowOther: true, min: 2, max: 2 },
		{ prompt: "Pick any", kind: "multi", options: ["A", "B"], allowOther: true, required: false },
	]);
	const fit = (answers: AskAnswerItem[]) => answerProblem(input, answer(answers));
	assert.deepEqual(fit([{ choices: ["A"] }, {}]), { index: 0, problem: "tooFew" });
	assert.deepEqual(fit([{ choices: ["A", "B", "C"] }, {}]), { index: 0, problem: "tooMany" });
	assert.deepEqual(fit([{ choices: ["A"], text: "D" }, {}]), undefined, "the own answer counts toward the counts");
	assert.deepEqual(fit([{ choices: ["A", "B"] }, { text: "D" }]), undefined, "an optional multi may be answered");
	assert.deepEqual(fit([{ choices: ["A", "B"] }, { text: "more", choices: ["A", "B", "C"] }]), {
		index: 1,
		problem: "notOffered",
	});
});

it("refuses 'Other' text when a choice question does not allow it", () => {
	const input = ask([{ prompt: "Pick one", kind: "choice", options: ["X", "Y"] }]);
	assert.deepEqual(answerProblem(input, answer([{ text: "Zed" }])), { index: 0, problem: "notAllowed" });
	assert.deepEqual(answerProblem(input, answer([{ choices: ["X"] }])), undefined);
});
