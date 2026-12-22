// The web search settings page: the owner chooses the provider (Exa or Tavily) and saves that provider's API key.
// The server keeps the key in Pi's vault; the page only ever reads whether one is saved, never the key itself.

import {
	Button,
	ButtonLink,
	Card,
	Field,
	Form,
	Heading,
	Input,
	Radio,
	SelectionControlAndLabel,
	Stack,
	Text,
} from "@earendil-works/elanor-react";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import type { AppProps } from "@earendil-works/pi-roam/v1/web";
import {
	ArrowBackIcon,
	ErrorLine,
	homePath,
	useAction,
	useHeld,
	useLinkHref,
	useLinks,
	useMe,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useRoute } from "@earendil-works/pi-roam/v1/web/kit";
import { type ReactNode, useEffect, useState } from "react";
import { type SearchProvider, type SearchSettings, SettingsBoard, type SettingsChange } from "./contract.ts";
import { messages } from "./messages.ts";
import styles from "./websearch-app.module.css";

const NO_READ = [] as const;
const PROVIDERS: readonly SearchProvider[] = ["exa", "tavily"];

/** The provider names as the page shows them. */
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
	readonly onSave: (change: SettingsChange) => Promise<WebSearchSaveState>;
};

/** The settings page's content: the title, the loading or error state, and the form once the settings arrive. */
export function WebSearchScreen({ settings, loading, saving, loadError, onSave }: WebSearchScreenProps) {
	const { t } = useMessages(messages);
	return (
		<Stack align="stretch" gap="large">
			<div className={styles.headingGroup}>
				<Heading level={1} size={3}>
					{t("pageTitle")}
				</Heading>
				<Text className={styles.subtitle}>{t("subtitle")}</Text>
			</div>
			{loadError !== undefined ? <ErrorLine text={loadError} /> : null}
			{loading || settings === undefined ? (
				<Card className={styles.card}>
					<Text className={styles.loading} data-websearch-loading="">
						{t("loading")}
					</Text>
				</Card>
			) : (
				<SettingsForm onSave={onSave} saving={saving} settings={settings} />
			)}
		</Stack>
	);
}

function SettingsForm({
	settings,
	saving,
	onSave,
}: {
	readonly settings: SearchSettings;
	readonly saving: boolean;
	readonly onSave: (change: SettingsChange) => Promise<WebSearchSaveState>;
}) {
	const { t } = useMessages(messages);
	const [provider, setProvider] = useState<SearchProvider>(settings.provider);
	const [apiKey, setApiKey] = useState("");
	const [show, setShow] = useState(false);
	const [saved, setSaved] = useState(false);
	const [error, setError] = useState<string | undefined>(undefined);
	const busy = saving;
	const current = providerLabel(t, settings.provider);
	const status = settings.hasKey ? t("statusWithKey", current) : t("statusNoKey", current);
	const needsKey = !settings.hasKey && apiKey.trim().length === 0;

	const changeProvider = (next: string) => {
		if (next === "exa" || next === "tavily") {
			setProvider(next);
			setSaved(false);
			setError(undefined);
		}
	};

	const submit = async () => {
		if (busy || needsKey) return;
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
		if (busy || !settings.hasKey) return;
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
		<Card className={styles.card}>
			<Form onFormSubmit={() => void submit()}>
				<Stack align="stretch" gap="medium">
					<Text className={styles.status} data-websearch-status={settings.hasKey ? "saved" : "none"}>
						{status}
					</Text>
					<Field.Root>
						<Field.Label>{t("provider")}</Field.Label>
						<Radio.Group
							aria-label={t("provider")}
							disabled={busy}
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
								disabled={busy}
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
								disabled={busy}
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
					{needsKey && error === undefined ? (
						<Text className={styles.status} data-websearch-needs-key="">
							{t("enterKey")}
						</Text>
					) : null}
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
				</Stack>
			</Form>
		</Card>
	);
}

export function WebSearchAppView(_props: AppProps) {
	const { t } = useMessages(messages);
	const me = useMe();
	if (me === undefined) return null;
	if (me.kind !== "person" || !me.owner) {
		return (
			<WebSearchPage away="not-owner">
				<div className={styles.headingGroup}>
					<Heading level={1} size={3}>
						{t("pageTitle")}
					</Heading>
					<Text className={styles.subtitle} data-websearch-only-owners="">
						{t("onlyOwners")}
					</Text>
				</div>
			</WebSearchPage>
		);
	}
	return <OwnerView />;
}

function OwnerView() {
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
			<WebSearchPage>
				<Card className={styles.card}>
					<Text className={styles.loading} data-websearch-loading="">
						{t("loading")}
					</Text>
				</Card>
			</WebSearchPage>
		);
	}
	if (board.kind === "failed") {
		return (
			<WebSearchPage>
				<ErrorLine text={board.error} />
			</WebSearchPage>
		);
	}
	if (board.kind === "unavailable") {
		return (
			<WebSearchPage>
				<Text className={styles.subtitle}>{board.why ?? t("notAvailable")}</Text>
			</WebSearchPage>
		);
	}

	const onSave = async (change: SettingsChange): Promise<WebSearchSaveState> => {
		if (boardRef === undefined) return { ok: false, error: t("notAvailable") };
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
		<WebSearchPage>
			<WebSearchScreen
				loadError={loadError}
				loading={settings === undefined}
				onSave={onSave}
				saving={save.pending}
				settings={settings}
			/>
		</WebSearchPage>
	);
}

/** The app's top-left back control: back to Coding on the current target, or Home at home. */
function WebSearchBackButton() {
	const { t } = useMessages(messages);
	const route = useRoute();
	const links = useLinks();
	const href = useLinkHref();
	if (route.kind === "target" || route.kind === "at") {
		return (
			<Button
				data-websearch-back=""
				density="compact"
				hierarchy="tertiary"
				iconStart={<ArrowBackIcon />}
				onClick={() => links.open(route.target, { kind: "app", app: CodingApp })}
				type="button"
			>
				{t("back")}
			</Button>
		);
	}
	return (
		<ButtonLink
			data-websearch-back=""
			density="compact"
			hierarchy="tertiary"
			href={href(homePath([]))}
			iconStart={<ArrowBackIcon />}
		>
			{t("back")}
		</ButtonLink>
	);
}

/** The app page: the top-left back control and the centered content column. */
function WebSearchPage({ children, away }: { readonly children: ReactNode; readonly away?: string }) {
	return (
		<main className={styles.page} data-websearch-app="" data-websearch-away={away}>
			<div className={styles.backBar}>
				<WebSearchBackButton />
			</div>
			<div className={styles.app} data-selectable="">
				{children}
			</div>
		</main>
	);
}
