// The question form of `roam.ask.questions`: one field set per question (a written answer, one option by radio, or
// several by checkbox, each choice and multi question with an optional "Other" written answer), and one submit that
// sends every answer together. The transcript's compact card draws the same fields; a settled request shows the
// person's own answers.

import {
	Button,
	Checkbox,
	Field,
	Fieldset,
	Form,
	Input,
	Radio,
	SelectionControlAndLabel,
	Separator,
	Stack,
	Text,
	TextArea,
} from "@earendil-works/elanor-react";
import type { Static } from "@earendil-works/pi-roam/v1";
import { ErrorLine, type RequestFormProps, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { type AskAnswerItem, type AskQuestion, type AskRequest, answerProblem, kindOf, optionsOf } from "./contract.ts";
import { messages } from "./messages.ts";

type Props = RequestFormProps<Static<typeof AskRequest.input>, Static<typeof AskRequest.answer>>;

/** The radio value of a "write your own answer" choice; option radios are prefixed with `option:`. */
const OTHER = "other";
const OPTION = "option:";

/** A stable key for a question: its id or its prompt, with its place so repeated prompts stay apart. */
function questionKey(question: AskQuestion, index: number): string {
	return `${question.id ?? question.prompt}#${index}`;
}

/** What a blank answer item carries: the question's id when it names one. */
function blankAnswer(question: AskQuestion): AskAnswerItem {
	return question.id === undefined ? {} : { id: question.id };
}

/** An answer's words for a read-only summary: its chosen options and written text, joined. */
function answerText(question: AskQuestion, item: AskAnswerItem | undefined, none: string): string {
	if (item === undefined) return none;
	const text = item.text?.trim() ?? "";
	if (kindOf(question) === "text") return text === "" ? none : text;
	const parts = [...(item.choices ?? [])];
	if (text !== "") parts.push(text);
	return parts.length === 0 ? none : parts.join(", ");
}

/** One question's field: its prompt and the control its kind takes. */
function QuestionField({
	index,
	count,
	question,
	item,
	compact,
	disabled,
	invalid,
	onChange,
}: {
	readonly index: number;
	readonly count: number;
	readonly question: AskQuestion;
	readonly item: AskAnswerItem;
	readonly compact: boolean;
	readonly disabled: boolean;
	readonly invalid: boolean;
	readonly onChange: (item: AskAnswerItem) => void;
}) {
	const { t } = useMessages(messages);
	const named = count > 1 ? `${index + 1}. ${question.prompt}` : question.prompt;
	const title = question.required === false ? `${named} (${t("optional")})` : named;
	const ident = question.id === undefined ? {} : { id: question.id };
	const kind = kindOf(question);
	if (kind === "text") {
		const value = item.text ?? "";
		return (
			<Field.Root invalid={invalid}>
				<Field.Label>{title}</Field.Label>
				{question.multiline === true ? (
					<TextArea
						aria-label={question.prompt}
						disabled={disabled}
						onValueChange={(next: string) => onChange({ ...ident, text: next })}
						rows={compact ? 3 : 4}
						value={value}
					/>
				) : (
					<Input
						aria-label={question.prompt}
						disabled={disabled}
						onValueChange={(next: string) => onChange({ ...ident, text: next })}
						value={value}
					/>
				)}
			</Field.Root>
		);
	}
	const options = optionsOf(question);
	if (kind === "choice") {
		const chosen = item.choices?.[0];
		const hasChoice = chosen !== undefined && options.includes(chosen);
		const otherSelected = item.text !== undefined && !hasChoice;
		const value = hasChoice ? `${OPTION}${chosen}` : otherSelected ? OTHER : "";
		return (
			<Fieldset.Root aria-invalid={invalid}>
				<Fieldset.Legend>{title}</Fieldset.Legend>
				<Radio.Group
					aria-invalid={invalid}
					aria-label={question.prompt}
					disabled={disabled}
					onValueChange={(next: string) => {
						if (next === OTHER) onChange({ ...ident, text: item.text ?? "" });
						else if (next.startsWith(OPTION)) onChange({ ...ident, choices: [next.slice(OPTION.length)] });
					}}
					value={value}
				>
					<Stack align="stretch" gap={compact ? "xxSmall" : "small"}>
						{options.map((option) => (
							<SelectionControlAndLabel
								key={option}
								control={
									<Radio.Root data-ask-option={option} value={`${OPTION}${option}`}>
										<Radio.Indicator />
									</Radio.Root>
								}
							>
								{option}
							</SelectionControlAndLabel>
						))}
						{question.allowOther === true && (
							<SelectionControlAndLabel
								control={
									<Radio.Root data-ask-other="" value={OTHER}>
										<Radio.Indicator />
									</Radio.Root>
								}
							>
								{t("other")}
							</SelectionControlAndLabel>
						)}
					</Stack>
				</Radio.Group>
				{question.allowOther === true && otherSelected && (
					<Input
						aria-label={t("otherPlaceholder")}
						disabled={disabled}
						onValueChange={(next: string) => onChange({ ...ident, text: next })}
						placeholder={t("otherPlaceholder")}
						value={item.text ?? ""}
					/>
				)}
			</Fieldset.Root>
		);
	}
	const chosen = item.choices ?? [];
	const toggle = (option: string, on: boolean) => {
		const next = on
			? [...chosen.filter((choice) => choice !== option), option]
			: chosen.filter((choice) => choice !== option);
		onChange({ ...ident, choices: next, ...(item.text === undefined ? {} : { text: item.text }) });
	};
	return (
		<Fieldset.Root aria-invalid={invalid}>
			<Fieldset.Legend>{title}</Fieldset.Legend>
			<Stack align="stretch" gap={compact ? "xxSmall" : "small"}>
				{options.map((option) => (
					<SelectionControlAndLabel
						key={option}
						control={
							<Checkbox.Root
								checked={chosen.includes(option)}
								data-ask-option={option}
								disabled={disabled}
								onCheckedChange={(on: boolean) => toggle(option, on)}
							>
								<Checkbox.Indicator />
							</Checkbox.Root>
						}
					>
						{option}
					</SelectionControlAndLabel>
				))}
			</Stack>
			{question.allowOther === true && (
				<Input
					aria-label={t("other")}
					disabled={disabled}
					onValueChange={(next: string) => onChange({ ...ident, choices: chosen, text: next })}
					placeholder={t("otherPlaceholder")}
					value={item.text ?? ""}
				/>
			)}
		</Fieldset.Root>
	);
}

/** The questionnaire's form: every question of the request, answered together by one submit. */
export function AskForm({
	input,
	compact,
	status,
	mine,
	draft,
	setDraft,
	canAnswer,
	answer,
	decline,
	refreshing,
	pending,
	failed,
}: Props) {
	const { t } = useMessages(messages);
	const [showErrors, setShowErrors] = useState(false);
	const questions = input.questions;
	const answers = questions.map((question, index) => draft?.answers[index] ?? blankAnswer(question));
	if (!compact && !refreshing && status === "resolved" && mine) {
		return (
			<Stack align="stretch" gap="small">
				<Separator />
				<Text>{t("answerHeading")}</Text>
				{questions.map((question, index) => (
					<Text
						key={questionKey(question, index)}
					>{`${question.prompt}: ${answerText(question, mine.answers[index], t("noAnswer"))}`}</Text>
				))}
			</Stack>
		);
	}
	if (!canAnswer && !refreshing) return null;
	const problem = answerProblem(input, { answers });
	const invalid = showErrors && problem !== undefined;
	const change = (index: number, item: AskAnswerItem) => {
		setDraft({ answers: answers.map((current, at) => (at === index ? item : current)) });
	};
	const submit = () => {
		if (!canAnswer || pending) return;
		if (problem !== undefined) {
			setShowErrors(true);
			return;
		}
		void answer({ answers });
	};
	const error = failed ? t("answerFailed") : invalid ? t("answerInvalid") : undefined;
	return (
		<Form onFormSubmit={submit}>
			<Stack align="stretch" gap={compact ? "small" : "medium"}>
				{questions.map((question, index) => (
					<QuestionField
						compact={compact}
						count={questions.length}
						disabled={pending}
						index={index}
						invalid={showErrors && problem?.index === index}
						item={answers[index]!}
						key={questionKey(question, index)}
						onChange={(item) => change(index, item)}
						question={question}
					/>
				))}
				{error !== undefined && <ErrorLine text={error} />}
				<Stack align="center" direction="row" gap="small">
					<Button disabled={pending} hierarchy="tertiary" onClick={() => void decline()} type="button">
						{t("decline")}
					</Button>
					<Button disabled={!canAnswer || pending} pending={pending} type="submit">
						{t(pending ? "submitting" : "submit")}
					</Button>
				</Stack>
			</Stack>
		</Form>
	);
}
