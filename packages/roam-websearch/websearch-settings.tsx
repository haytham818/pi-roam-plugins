// The web search Settings part: the owner chooses the provider (Exa or Tavily) and saves that provider's API key.
// The server keeps the key in Pi's vault; the part only ever reads whether one is saved, never the key itself.

import { Button, Field, Form, Input, Radio, SelectionControlAndLabel, Stack, Text } from "@earendil-works/elanor-react";
import {
	ErrorLine,
	RowNote,
	type ThingSettingsProps,
	useAction,
	useHeld,
	useMe,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect, useState } from "react";
import {
	type SearchProvider,
	type SearchSettings,
	SettingsBoard,
	type SettingsChange,
	type WebSearchSettingsKind,
} from "./contract.ts";
import { messages } from "./messages.ts";
import styles from "./websearch-settings.module.css";

const NO_READ = [] as const;
const PROVIDERS: readonly SearchProvider[] = ["exa", "tavily"];

/** The provider names as the part shows them. */
function providerLabel(t: (key: "providerExa" | "providerTavily") => string, provider: SearchProvider): string {
	return provider === "exa" ? t("providerExa") : t("providerTavily");
}

/** What saving a settings change came to, for the form to show. */
export type WebSearchSaveState = { readonly ok: true } | { readonly ok: false; readonly error: string };

export type WebSearchScreenProps = {
	readonly settings: SearchSettings | undefined;
	readonly loading: boolean;
	readonly saving: boolean;
	readonly loadError: string | undefined;
	readonly readOnly: boolean;
	readonly onSave: (change: SettingsChange) => Promise<WebSearchSaveState>;
};

/** The settings content: the intro note, any load error, and the form once the settings arrive. */
export function WebSearchScreen({ settings, loading, saving, loadError, readOnly, onSave }: WebSearchScreenProps) {
	const { t } = useMessages(messages);
	return (
		<Stack align="stretch" data-websearch-settings={readOnly ? "read" : "write"} gap="medium">
			<RowNote data={{ "data-websearch-intro": "" }}>{t("subtitle")}</RowNote>
			{loadError !== undefined ? <ErrorLine text={loadError} /> : null}
			{loading || settings === undefined ? (
				<Text className={styles.loading} data-websearch-loading="">
					{t("loading")}
				</Text>
			) : (
				<SettingsForm onSave={onSave} readOnly={readOnly} saving={saving} settings={settings} />
			)}
		</Stack>
	);
}

function SettingsForm({
	settings,
	saving,
	readOnly,
	onSave,
}: {
	readonly settings: SearchSettings;
	readonly saving: boolean;
	readonly readOnly: boolean;
	readonly onSave: (change: SettingsChange) => Promise<WebSearchSaveState>;
}) {
	const { t } = useMessages(messages);
	const [provider, setProvider] = useState<SearchProvider>(settings.provider);
	const [apiKey, setApiKey] = useState("");
	const [show, setShow] = useState(false);
	const [saved, setSaved] = useState(false);
	const [error, setError] = useState<string | undefined>(undefined);
	const busy = saving;
	const disabled = busy || readOnly;
	const current = providerLabel(t, settings.provider);
	const status = settings.hasKey ? t("statusWithKey", current) : t("statusNoKey", current);
	const needsKey = !settings.hasKey && apiKey.trim().length === 0;

	const changeProvider = (next: string) => {
		if (readOnly) return;
		if (next === "exa" || next === "tavily") {
			setProvider(next);
			setSaved(false);
			setError(undefined);
		}
	};

	const submit = async () => {
		if (disabled || needsKey) return;
		const trimmed = apiKey.trim();
		const change: SettingsChange = trimmed.length > 0 ? { provider, apiKey: trimmed } : { provider };
		const result = await onSave(change);
		if (result.ok) {
			setApiKey("");
			setShow(false);
			setSaved(true);
			setError(undefined);
		} else {
			setSaved(false);
			setError(result.error.length > 0 ? result.error : t("saveFailed"));
		}
	};

	const removeKey = async () => {
		if (disabled || !settings.hasKey) return;
		const result = await onSave({ provider, clearKey: true });
		if (result.ok) {
			setApiKey("");
			setShow(false);
			setSaved(true);
			setError(undefined);
		} else {
			setSaved(false);
			setError(result.error.length > 0 ? result.error : t("saveFailed"));
		}
	};

	return (
		<Form onFormSubmit={() => void submit()}>
			<Stack align="stretch" gap="medium">
				<Text className={styles.status} data-websearch-status={settings.hasKey ? "saved" : "none"}>
					{status}
				</Text>
				<Field.Root>
					<Field.Label>{t("provider")}</Field.Label>
					<Radio.Group
						aria-label={t("provider")}
						disabled={disabled}
						onValueChange={changeProvider}
						value={provider}
					>
						<Stack gap="xxSmall">
							{PROVIDERS.map((option) => (
								<SelectionControlAndLabel
									control={
										<Radio.Root data-websearch-provider={option} key={option} value={option}>
											<Radio.Indicator />
										</Radio.Root>
									}
									key={option}
								>
									{providerLabel(t, option)}
								</SelectionControlAndLabel>
							))}
						</Stack>
					</Radio.Group>
					<Field.Description>
						{provider === "exa" ? t("providerExaHint") : t("providerTavilyHint")}
					</Field.Description>
				</Field.Root>
				<Field.Root invalid={needsKey && error !== undefined}>
					<Field.Label>{t("apiKey")}</Field.Label>
					<Stack align="center" direction="row" gap="small">
						<Input
							aria-label={t("apiKey")}
							autoComplete="new-password"
							data-websearch-key=""
							disabled={disabled}
							onValueChange={(next: string) => {
								setApiKey(next);
								setSaved(false);
								setError(undefined);
							}}
							placeholder={settings.hasKey ? t("apiKeyReplacePlaceholder") : t("apiKeyPlaceholder")}
							spellCheck={false}
							type={show ? "text" : "password"}
							value={apiKey}
						/>
						<Button
							data-websearch-show={show ? "shown" : "hidden"}
							disabled={disabled}
							hierarchy="tertiary"
							onClick={() => setShow((now) => !now)}
							type="button"
						>
							{show ? t("hide") : t("show")}
						</Button>
					</Stack>
					<Field.Description>{settings.hasKey ? t("apiKeySaved") : t("apiKeyHint")}</Field.Description>
				</Field.Root>
				{error !== undefined ? <ErrorLine text={error} /> : null}
				{!readOnly && needsKey && error === undefined ? (
					<Text className={styles.status} data-websearch-needs-key="">
						{t("enterKey")}
					</Text>
				) : null}
				{readOnly ? null : (
					<Stack align="center" direction="row" gap="small">
						<Button data-websearch-save="" disabled={busy || needsKey} pending={busy} type="submit">
							{t(busy ? "saving" : "save")}
						</Button>
						{settings.hasKey ? (
							<Button
								data-websearch-remove=""
								disabled={busy}
								hierarchy="tertiary"
								onClick={() => void removeKey()}
								type="button"
							>
								{t("removeKey")}
							</Button>
						) : null}
						{saved ? (
							<Text className={styles.status} data-websearch-saved="">
								{t("saved")}
							</Text>
						) : null}
					</Stack>
				)}
			</Stack>
		</Form>
	);
}

/** The Settings part: owners configure web search; others see why not. `readOnly` offers no changes. */
export function WebSearchSettings({ readOnly }: ThingSettingsProps<typeof WebSearchSettingsKind>) {
	const { t } = useMessages(messages);
	const me = useMe();
	if (me === undefined) return null;
	if (me.kind !== "person" || !me.owner) {
		return <RowNote data={{ "data-websearch-only-owners": "" }}>{t("onlyOwners")}</RowNote>;
	}
	return <OwnerView readOnly={readOnly} />;
}

function OwnerView({ readOnly }: { readonly readOnly: boolean }) {
	const { t } = useMessages(messages);
	const board = useHeld(SettingsBoard, {}, NO_READ);
	const boardRef = board.kind === "ready" ? board.held.plain : undefined;
	const load = useAction(boardRef);
	const save = useAction(boardRef);
	const [settings, setSettings] = useState<SearchSettings | undefined>(undefined);
	const [loadError, setLoadError] = useState<string | undefined>(undefined);

	useEffect(() => {
		if (boardRef === undefined) return;
		let cancelled = false;
		void load
			.run((ctx) => boardRef.settings({}, ctx))
			.then((result) => {
				if (cancelled) return;
				if (result.kind === "done") {
					setSettings(result.value);
					setLoadError(undefined);
				} else if (result.kind === "failed") {
					setLoadError(result.error);
				}
			});
		return () => {
			cancelled = true;
		};
		// `load.run` stays one function for the visit: depending on `load` itself would rerun on every pending flip and loop.
	}, [boardRef, load.run]);

	if (board.kind === "loading") {
		return (
			<Text className={styles.loading} data-websearch-loading="">
				{t("loading")}
			</Text>
		);
	}
	if (board.kind === "failed") {
		return <ErrorLine text={board.error} />;
	}
	if (board.kind === "unavailable") {
		return <Text className={styles.status}>{board.why ?? t("notAvailable")}</Text>;
	}

	const onSave = async (change: SettingsChange): Promise<WebSearchSaveState> => {
		if (readOnly || boardRef === undefined) return { ok: false, error: t("notAvailable") };
		const result = await save.run(async (ctx) => {
			await boardRef.update(change, ctx);
			return await boardRef.settings({}, ctx);
		});
		if (result.kind === "done") {
			setSettings(result.value);
			setLoadError(undefined);
			return { ok: true };
		}
		if (result.kind === "failed") return { ok: false, error: result.error };
		return { ok: false, error: t("busy") };
	};

	return (
		<WebSearchScreen
			loadError={loadError}
			loading={settings === undefined}
			onSave={onSave}
			readOnly={readOnly}
			saving={save.pending}
			settings={settings}
		/>
	);
}
