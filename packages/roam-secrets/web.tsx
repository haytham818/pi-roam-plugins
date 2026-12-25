// The secret request's form on the page: a password field, where to remember the value, how long, and Save or Decline.
// In the transcript's compact card the form opens its full sheet as it mounts, so the dialog appears in front of the
// person; in the sheet (and the Inbox) it draws the fields directly. The value goes straight to the server through
// `SecretAnswer.submit` and never through the request's checked answer.

import { Button, Field, Form, Input, Radio, SelectionControlAndLabel, Stack, Text } from "@earendil-works/elanor-react";
import { defineFacet, type Static, Translations } from "@earendil-works/pi-roam/v1";
import {
	CheckRow,
	ErrorLine,
	KeyIcon,
	type RequestFormProps,
	requestForm,
	thingPage,
	useAction,
	useHeld,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { switchesPage } from "@earendil-works/pi-roam/v1/web/harness";
import { useEffect, useState } from "react";
import {
	SECRET_SWITCHES,
	SecretAnswer,
	SecretAsk,
	type SecretLifetime,
	type SecretScope,
	SecretsSettingsKind,
	SecretToolsKind,
} from "./contract.ts";
import { messages } from "./messages.ts";
import { SavedSecretsSettings } from "./secrets-settings.tsx";

type Props = RequestFormProps<Static<typeof SecretAsk.input>, Static<typeof SecretAsk.answer>>;

const NO_READ = [] as const;
const SCOPES: readonly SecretScope[] = ["conversation", "project", "global"];
const LIFETIMES: readonly SecretLifetime[] = ["once", "10m", "1d", "1mo", "forever"];
const SCOPE_LABEL = {
	conversation: "scopeConversation",
	project: "scopeProject",
	global: "scopeGlobal",
} as const;
const LIFETIME_LABEL = {
	once: "lifetimeOnce",
	"10m": "lifetime10m",
	"1d": "lifetime1d",
	"1mo": "lifetime1mo",
	forever: "lifetimeForever",
} as const;

export function SecretForm(props: Props) {
	const { t } = useMessages(messages);
	const { request, input, compact, canAnswer, refreshing, pending, failed, openSheet, decline } = props;
	const answering = canAnswer || refreshing;
	const hold = useHeld(SecretAnswer, answering ? {} : undefined, NO_READ);
	const action = useAction(hold.kind === "ready" ? hold.held.plain : undefined);
	const [value, setValue] = useState("");
	const [show, setShow] = useState(false);
	const [scope, setScope] = useState<SecretScope>("conversation");
	const [lifetime, setLifetime] = useState<SecretLifetime>("once");

	// The compact card in the transcript opens the full dialog as soon as it appears. The effect runs once per
	// canAnswer turn, so closing the sheet leaves the card's button to reopen it.
	useEffect(() => {
		if (compact && canAnswer) openSheet();
	}, [compact, canAnswer, openSheet]);

	if (compact) {
		if (!canAnswer && !refreshing) return null;
		return (
			<Button data-secret-open="" disabled={!canAnswer} onClick={openSheet}>
				{t("enter")}
			</Button>
		);
	}
	if (!canAnswer && !refreshing) return null;

	const busy = pending || action.pending;
	const disabled = busy || refreshing;
	const missing = value.length === 0;
	const error = action.error ?? (failed ? t("answerFailed") : undefined);
	const submit = () => {
		if (!canAnswer || busy || missing || hold.kind !== "ready") return;
		const plain = hold.held.plain;
		void action.run(async (ctx) => {
			await plain.submit({ request, value, scope, lifetime }, ctx);
			setValue("");
			setShow(false);
		});
	};
	return (
		<div data-secret-form="" hidden={refreshing} inert={refreshing || busy}>
			<Form onFormSubmit={submit}>
				<Stack align="stretch" gap="medium">
					<Stack align="stretch" gap="xxSmall">
						<Text data-secret-name={input.name}>{t("requestFor", input.name)}</Text>
						<Text data-secret-reason="">{input.reason}</Text>
					</Stack>
					<Field.Root invalid={missing && action.error !== undefined}>
						<Field.Label>{t("value")}</Field.Label>
						<Stack align="center" direction="row" gap="small">
							<Input
								aria-label={t("value")}
								autoComplete="new-password"
								autoFocus
								data-secret-value={input.name}
								disabled={disabled}
								onValueChange={(next: string) => setValue(next)}
								placeholder={t("valuePlaceholder")}
								spellCheck={false}
								type={show ? "text" : "password"}
								value={value}
							/>
							<Button
								data-secret-show={show ? "shown" : "hidden"}
								disabled={disabled}
								hierarchy="tertiary"
								onClick={() => setShow(!show)}
								type="button"
							>
								{show ? t("hide") : t("show")}
							</Button>
						</Stack>
						<Field.Description>{t("valueHint")}</Field.Description>
					</Field.Root>
					<Field.Root>
						<Field.Label>{t("scope")}</Field.Label>
						<Radio.Group
							aria-label={t("scope")}
							disabled={disabled}
							onValueChange={(next: string) => {
								if ((SCOPES as readonly string[]).includes(next)) setScope(next as SecretScope);
							}}
							value={scope}
						>
							<Stack gap="xxSmall">
								{SCOPES.map((option) => (
									<SelectionControlAndLabel
										control={
											<Radio.Root data-secret-scope={option} value={option}>
												<Radio.Indicator />
											</Radio.Root>
										}
										key={option}
									>
										{t(SCOPE_LABEL[option])}
									</SelectionControlAndLabel>
								))}
							</Stack>
						</Radio.Group>
					</Field.Root>
					<Field.Root>
						<Field.Label>{t("lifetime")}</Field.Label>
						<Radio.Group
							aria-label={t("lifetime")}
							disabled={disabled}
							onValueChange={(next: string) => {
								if ((LIFETIMES as readonly string[]).includes(next)) setLifetime(next as SecretLifetime);
							}}
							value={lifetime}
						>
							<Stack gap="xxSmall">
								{LIFETIMES.map((option) => (
									<SelectionControlAndLabel
										control={
											<Radio.Root data-secret-lifetime={option} value={option}>
												<Radio.Indicator />
											</Radio.Root>
										}
										key={option}
									>
										{t(LIFETIME_LABEL[option])}
									</SelectionControlAndLabel>
								))}
							</Stack>
						</Radio.Group>
					</Field.Root>
					{error !== undefined && <ErrorLine text={error} />}
					<Stack align="center" direction="row" gap="small">
						<Button
							data-secret-decline=""
							disabled={busy}
							hierarchy="tertiary"
							onClick={() => void decline()}
							type="button"
						>
							{t("decline")}
						</Button>
						<Button data-secret-submit="" disabled={disabled || missing} pending={busy} type="submit">
							{t(busy ? "submitting" : "submit")}
						</Button>
					</Stack>
				</Stack>
			</Form>
		</div>
	);
}

export default defineFacet((_host, self) => {
	requestForm(self, SecretAsk, SecretForm);
	switchesPage(self, SecretToolsKind, {
		title: messages.message("toolsTitle"),
		icon: KeyIcon,
		makeRow: CheckRow,
		note: messages.message("toolsNote"),
		hiddenLine: messages.message("toolsHidden"),
		switches: SECRET_SWITCHES,
		labels: {
			request: { label: messages.message("toolRequest"), line: messages.message("toolRequestLine") },
			run: { label: messages.message("toolRun"), line: messages.message("toolRunLine") },
			list: { label: messages.message("toolList") },
			forget: { label: messages.message("toolForget") },
		},
	});
	thingPage(self, SecretsSettingsKind, {
		title: messages.message("kindTitle"),
		icon: KeyIcon,
		views: [],
		configuration: true,
		settings: { component: SavedSecretsSettings },
	});
	self.contribute(Translations, messages.translations);
});
