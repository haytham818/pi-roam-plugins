// The ask Settings part: the owner blocks Pi's built-in ask tool so agents ask with Roam Ask instead. The switch saves
// as it changes; a read-only view keeps the switch fixed.

import { Stack, Text } from "@earendil-works/elanor-react";
import {
	ErrorLine,
	RowList,
	RowNote,
	SwitchRow,
	type ThingSettingsProps,
	useAction,
	useHeld,
	useMe,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect, useState } from "react";
import { type AskSettingsKind, type AskSettings as AskSettingsValue, SettingsBoard } from "./contract.ts";
import { messages } from "./messages.ts";

const NO_READ = [] as const;

/** The Settings part: owners toggle the switch; others see why not. `readOnly` offers no changes. */
export function AskSettings({ readOnly }: ThingSettingsProps<typeof AskSettingsKind>) {
	const { t } = useMessages(messages);
	const me = useMe();
	if (me === undefined) return null;
	if (me.kind !== "person" || !me.owner) {
		return <RowNote data={{ "data-ask-only-owners": "" }}>{t("onlyOwners")}</RowNote>;
	}
	return <OwnerView readOnly={readOnly} />;
}

function OwnerView({ readOnly }: { readonly readOnly: boolean }) {
	const { t } = useMessages(messages);
	const board = useHeld(SettingsBoard, {}, NO_READ);
	const boardRef = board.kind === "ready" ? board.held.plain : undefined;
	const load = useAction(boardRef);
	const save = useAction(boardRef);
	const [settings, setSettings] = useState<AskSettingsValue | undefined>(undefined);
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
		return <Text data-ask-loading="">{t("loading")}</Text>;
	}
	if (board.kind === "failed") {
		return <ErrorLine text={board.error} />;
	}
	if (board.kind === "unavailable") {
		return <Text>{board.why ?? t("notAvailable")}</Text>;
	}

	const toggle = (on: boolean) => {
		if (readOnly || boardRef === undefined) return;
		void save.run(async (ctx) => {
			setSettings(await boardRef.update({ blockBuiltinAsk: on }, ctx));
		});
	};

	return (
		<Stack align="stretch" data-ask-settings={readOnly ? "read" : "write"} gap="medium">
			<RowNote>{t("subtitle")}</RowNote>
			{loadError !== undefined ? <ErrorLine text={loadError} /> : null}
			{settings === undefined ? (
				<Text data-ask-loading="">{t("loading")}</Text>
			) : (
				<RowList>
					<SwitchRow
						checked={settings.blockBuiltinAsk}
						data={{ "data-ask-block-builtin": "" }}
						description={t("blockBuiltinAskLine")}
						disabled={save.pending}
						label={t("blockBuiltinAsk")}
						onChange={readOnly ? undefined : toggle}
					/>
				</RowList>
			)}
			<ErrorLine text={save.error} />
		</Stack>
	);
}
