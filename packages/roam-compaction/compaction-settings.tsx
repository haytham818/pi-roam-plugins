// The compaction Settings part: the owner sets automatic compaction's switch and thresholds. Each amount left empty
// uses Durable's default; the whole form saves once.

import { Button, Field, Input, Stack, Text } from "@earendil-works/elanor-react";
import {
	ErrorLine,
	RowNote,
	SwitchRow,
	type ThingSettingsProps,
	useAction,
	useHeld,
	useMe,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect, useState } from "react";
import styles from "./compaction-settings.module.css";
import {
	COMPACTION_DEFAULTS,
	type CompactionChange,
	type CompactionSettingsKind,
	type CompactionSettingsView as Settings,
	SettingsBoard,
} from "./contract.ts";
import { messages } from "./messages.ts";

const NO_READ = [] as const;

/** What saving the form came to, for the screen to show. */
export type CompactionSaveState = { readonly ok: true } | { readonly ok: false; readonly error: string };

/** A written amount: the number, `null` (left empty: the default), or `"invalid"` (not a non-negative whole number). */
function parseTokens(text: string): number | null | "invalid" {
	const trimmed = text.trim();
	if (trimmed === "") return null;
	if (!/^\d+$/.test(trimmed)) return "invalid";
	const value = Number(trimmed);
	return Number.isSafeInteger(value) && value >= 0 ? value : "invalid";
}

/** A saved amount as the field shows it. */
function textOf(value: number | null): string {
	return value === null ? "" : String(value);
}

export type CompactionScreenProps = {
	readonly settings: Settings | undefined;
	readonly loading: boolean;
	readonly saving: boolean;
	readonly loadError: string | undefined;
	readonly readOnly: boolean;
	readonly onSave: (change: CompactionChange) => Promise<CompactionSaveState>;
};

/** The settings content: the intro note, any load error, and the form once the settings arrive. */
export function CompactionScreen({ settings, loading, saving, loadError, readOnly, onSave }: CompactionScreenProps) {
	const { t } = useMessages(messages);
	return (
		<Stack align="stretch" data-compaction-settings={readOnly ? "read" : "write"} gap="medium">
			<RowNote data={{ "data-compaction-intro": "" }}>{t("subtitle")}</RowNote>
			{loadError !== undefined ? <ErrorLine text={loadError} /> : null}
			{loading || settings === undefined ? (
				<Text className={styles.loading} data-compaction-loading="">
					{t("loading")}
				</Text>
			) : (
				<CompactionForm onSave={onSave} readOnly={readOnly} saving={saving} settings={settings} />
			)}
		</Stack>
	);
}

function CompactionForm({
	settings,
	saving,
	readOnly,
	onSave,
}: {
	readonly settings: Settings;
	readonly saving: boolean;
	readonly readOnly: boolean;
	readonly onSave: (change: CompactionChange) => Promise<CompactionSaveState>;
}) {
	const { t } = useMessages(messages);
	const [enabled, setEnabled] = useState(settings.enabled);
	const [reserveTokens, setReserveTokens] = useState(textOf(settings.reserveTokens));
	const [backgroundTokens, setBackgroundTokens] = useState(textOf(settings.backgroundTokens));
	const [keepRecentTokens, setKeepRecentTokens] = useState(textOf(settings.keepRecentTokens));
	const [saved, setSaved] = useState(false);
	const [error, setError] = useState<string | undefined>(undefined);
	// A saved change comes back as the new settings: show them as saved (a reset clears the fields).
	useEffect(() => {
		setEnabled(settings.enabled);
		setReserveTokens(textOf(settings.reserveTokens));
		setBackgroundTokens(textOf(settings.backgroundTokens));
		setKeepRecentTokens(textOf(settings.keepRecentTokens));
	}, [settings]);
	const parsed = {
		reserveTokens: parseTokens(reserveTokens),
		backgroundTokens: parseTokens(backgroundTokens),
		keepRecentTokens: parseTokens(keepRecentTokens),
	};
	const invalid =
		parsed.reserveTokens === "invalid" ||
		parsed.backgroundTokens === "invalid" ||
		parsed.keepRecentTokens === "invalid";
	const busy = saving;
	const disabled = busy || readOnly;

	const edited = () => {
		setSaved(false);
		setError(undefined);
	};

	const apply = async (change: CompactionChange) => {
		const result = await onSave(change);
		if (result.ok) {
			setSaved(true);
			setError(undefined);
		} else {
			setSaved(false);
			setError(result.error.length > 0 ? result.error : t("saveFailed"));
		}
	};

	const submit = async () => {
		if (disabled || invalid) return;
		await apply({
			enabled,
			reserveTokens: parsed.reserveTokens === "invalid" ? null : parsed.reserveTokens,
			backgroundTokens: parsed.backgroundTokens === "invalid" ? null : parsed.backgroundTokens,
			keepRecentTokens: parsed.keepRecentTokens === "invalid" ? null : parsed.keepRecentTokens,
		});
	};

	const reset = async () => {
		if (disabled) return;
		await apply({ enabled: true, reserveTokens: null, backgroundTokens: null, keepRecentTokens: null });
	};

	const amountField = (
		key: "reserveTokens" | "backgroundTokens" | "keepRecentTokens",
		value: string,
		setValue: (next: string) => void,
		placeholder: number,
	) => (
		<Field.Root invalid={parsed[key] === "invalid"}>
			<Field.Label>{t(key)}</Field.Label>
			<Input
				aria-label={t(key)}
				data-compaction-field={key}
				disabled={disabled}
				inputMode="numeric"
				onValueChange={(next: string) => {
					setValue(next);
					edited();
				}}
				placeholder={t("emptyPlaceholder", placeholder)}
				spellCheck={false}
				value={value}
			/>
			<Field.Description>{t(`${key}Line` as const)}</Field.Description>
		</Field.Root>
	);

	return (
		<Stack align="stretch" gap="medium">
			<SwitchRow
				checked={enabled}
				data={{ "data-compaction-enabled": "" }}
				description={t("enabledLine")}
				disabled={disabled}
				label={t("enabled")}
				onChange={
					readOnly
						? undefined
						: (on) => {
								setEnabled(on);
								edited();
							}
				}
			/>
			{amountField("reserveTokens", reserveTokens, setReserveTokens, COMPACTION_DEFAULTS.reserveTokens)}
			{amountField("backgroundTokens", backgroundTokens, setBackgroundTokens, COMPACTION_DEFAULTS.backgroundTokens)}
			{amountField("keepRecentTokens", keepRecentTokens, setKeepRecentTokens, COMPACTION_DEFAULTS.keepRecentTokens)}
			{invalid ? (
				<Text className={styles.status} data-compaction-invalid="">
					{t("invalidNumber")}
				</Text>
			) : null}
			{error !== undefined ? <ErrorLine text={error} /> : null}
			{readOnly ? null : (
				<Stack align="center" direction="row" gap="small">
					<Button
						data-compaction-save=""
						disabled={busy || invalid}
						pending={busy}
						onClick={() => void submit()}
						type="button"
					>
						{t(busy ? "saving" : "save")}
					</Button>
					<Button
						data-compaction-reset=""
						disabled={busy}
						hierarchy="tertiary"
						onClick={() => void reset()}
						type="button"
					>
						{t(busy ? "resetting" : "reset")}
					</Button>
					{saved ? (
						<Text className={styles.status} data-compaction-saved="">
							{t("saved")}
						</Text>
					) : null}
				</Stack>
			)}
		</Stack>
	);
}

/** The Settings part: owners configure automatic compaction; others see why not. `readOnly` offers no changes. */
export function CompactionSettings({ readOnly }: ThingSettingsProps<typeof CompactionSettingsKind>) {
	const { t } = useMessages(messages);
	const me = useMe();
	if (me === undefined) return null;
	if (me.kind !== "person" || !me.owner) {
		return <RowNote data={{ "data-compaction-only-owners": "" }}>{t("onlyOwners")}</RowNote>;
	}
	return <OwnerView readOnly={readOnly} />;
}

function OwnerView({ readOnly }: { readonly readOnly: boolean }) {
	const { t } = useMessages(messages);
	const board = useHeld(SettingsBoard, {}, NO_READ);
	const boardRef = board.kind === "ready" ? board.held.plain : undefined;
	const load = useAction(boardRef);
	const save = useAction(boardRef);
	const [settings, setSettings] = useState<Settings | undefined>(undefined);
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
			<Text className={styles.loading} data-compaction-loading="">
				{t("loading")}
			</Text>
		);
	}
	if (board.kind === "failed") return <ErrorLine text={board.error} />;
	if (board.kind === "unavailable") return <Text className={styles.status}>{board.why ?? t("notAvailable")}</Text>;

	const onSave = async (change: CompactionChange): Promise<CompactionSaveState> => {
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
		<CompactionScreen
			loadError={loadError}
			loading={settings === undefined}
			onSave={onSave}
			readOnly={readOnly}
			saving={save.pending}
			settings={settings}
		/>
	);
}
