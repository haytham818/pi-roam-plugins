// The auto rename Settings part: the owner picks the model used to name conversations. The model list comes from the
// providers plugin's picker hook (available to new sessions at Pi), and the choice is saved on the server.

import { Stack, Text } from "@earendil-works/elanor-react";
import { PI_WORKSPACE } from "@earendil-works/pi-roam/v1";
import {
	ErrorLine,
	RowList,
	RowNote,
	type ThingSettingsProps,
	useAction,
	useHeld,
	useMe,
	useMessages,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import { ModelPicker, useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import { useEffect, useState } from "react";
import styles from "./autoname-settings.module.css";
import {
	type AutoNameSettingsKind,
	type ModelChoiceOrNull,
	type AutoNameSettings as Settings,
	SettingsBoard,
} from "./contract.ts";
import { messages } from "./messages.ts";

const NO_READ = [] as const;
const INFO = ["info"] as const;

/** The Settings part: owners choose a model; others see why not. `readOnly` offers no changes. */
export function AutoNameSettings({ readOnly }: ThingSettingsProps<typeof AutoNameSettingsKind>) {
	const { t } = useMessages(messages);
	const me = useMe();
	if (me === undefined) return null;
	if (me.kind !== "person" || !me.owner) {
		return <RowNote data={{ "data-autoname-only-owners": "" }}>{t("onlyOwners")}</RowNote>;
	}
	return <OwnerView readOnly={readOnly} />;
}

function OwnerView({ readOnly }: { readonly readOnly: boolean }) {
	const { t } = useMessages(messages);
	const pi = useWorkspace(PI_WORKSPACE, INFO);
	const piId = pi.kind === "ready" ? pi.held.data.info.workspace : undefined;
	const offered = useSessionModels(piId, "new");
	const models = offered.kind === "ready" ? offered.rows : undefined;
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
			<Text className={styles.loading} data-autoname-loading="">
				{t("loading")}
			</Text>
		);
	}
	if (board.kind === "failed") return <ErrorLine text={board.error} />;
	if (board.kind === "unavailable") return <Text className={styles.status}>{board.why ?? t("notAvailable")}</Text>;

	const change = async (model: ModelChoiceOrNull): Promise<string | undefined> => {
		if (readOnly || boardRef === undefined) return t("notAvailable");
		const result = await save.run(async (ctx) => {
			await boardRef.update({ model }, ctx);
			return boardRef.settings({}, ctx);
		});
		if (result.kind === "done") {
			setSettings(result.value);
			setLoadError(undefined);
			return undefined;
		}
		if (result.kind === "failed") return result.error;
		return t("busy");
	};

	const modelsError =
		offered.kind === "failed" ? offered.error : offered.kind === "unavailable" ? offered.why : undefined;

	return (
		<Stack align="stretch" data-autoname-settings={readOnly ? "read" : "write"} gap="medium">
			<RowNote data={{ "data-autoname-intro": "" }}>{t("subtitle")}</RowNote>
			{loadError !== undefined ? <ErrorLine text={loadError} /> : null}
			{settings === undefined ? (
				<Text className={styles.loading} data-autoname-loading="">
					{t("loading")}
				</Text>
			) : (
				<Stack align="stretch" gap="small">
					<RowList data={{ "data-autoname-models": "" }}>
						<ModelPicker
							models={models}
							onChange={
								readOnly
									? undefined
									: (choice) => {
											void change(choice);
										}
							}
							onNone={
								readOnly
									? undefined
									: () => {
											void change(null);
										}
							}
							value={settings.model}
							variant="rows"
						/>
					</RowList>
					{modelsError !== undefined ? <ErrorLine text={modelsError} /> : null}
					{save.error !== undefined ? <ErrorLine text={save.error} /> : null}
					{!readOnly && settings.model === null ? (
						<Text className={styles.status} data-autoname-no-model="">
							{t("noModel")}
						</Text>
					) : null}
				</Stack>
			)}
		</Stack>
	);
}
