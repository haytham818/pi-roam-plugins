// The Entries management app, its Global settings row, and the page hold that feeds the row menus' orphan list.

import { Button } from "@earendil-works/elanor-react";
import { PI_WORKSPACE, type ThingId, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	type AppProps,
	ChevronRightIcon,
	ChoiceRow,
	ConfirmSheet,
	ErrorLine,
	homePath,
	LayersIcon,
	RowHeading,
	RowList,
	RowNote,
	useHeld,
	useKindIcon,
	useLinkHref,
	useLinks,
	useManagedThings,
	useMe,
	useMessages,
	useNames,
	useWorkspace,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { TitledPage } from "@earendil-works/pi-roam/v1/web/things";
import { useEffect, useState } from "react";
import { EntriesApp, RoamThingsBoard } from "./contract.ts";
import { messages } from "./messages.ts";
import { publishOrphans } from "./orphans.ts";

/** What the entries page and its hold read of Global: its own workspace id. */
const INFO = ["info"] as const;
/** No params: one shared hold of the owner's board. */
const BOARD_PARAMS = {} as const;
/** No member read: the board is called through `useAction`/`ConfirmSheet`. */
const NO_READ = [] as const;

/** The real id of Global, or `undefined` while it loads or the reader isn't let in. */
function useGlobalId(): WorkspaceId | undefined {
	const held = useWorkspace(PI_WORKSPACE, INFO);
	return held.kind === "ready" && held.held.data.info?.present === true ? held.held.data.info.workspace : undefined;
}

/** Global's settings row for the Entries app. Inside the owner's "Things" section. */
export function EntriesSettingRow() {
	const { t } = useMessages(messages);
	const pi = useGlobalId();
	const managed = useManagedThings(pi ?? PI_WORKSPACE);
	const linkHref = useLinkHref();
	const left =
		pi !== undefined && managed.kind === "ready"
			? managed.rows.filter((row) => !row.available && row.from === null).length
			: 0;
	const href = linkHref(homePath([], EntriesApp));
	return (
		<ValueRow
			Icon={LayersIcon}
			data={{ "data-roam-entries-row": "" }}
			href={href}
			label={t("entriesRow")}
			value={left > 0 ? t("entriesRowCount", left) : undefined}
		/>
	);
}

/** The page hold that keeps the row menu's orphan list current for the signed-in owner. */
export function BoardHold() {
	const me = useMe();
	const owner = me?.kind === "person" && me.owner;
	useEffect(() => {
		if (!owner) publishOrphans(new Map());
	}, [owner]);
	return owner ? <OwnerOrphansHold /> : null;
}

/** Resolves Global's real id for the page hold's list. */
function OwnerOrphansHold() {
	const pi = useGlobalId();
	return pi === undefined ? null : <OrphansIn pi={pi} />;
}

/** Holds Global's management listing and publishes its fixed orphan entries to the row menus. */
function OrphansIn({ pi }: { readonly pi: WorkspaceId }) {
	const managed = useManagedThings(pi);
	useEffect(() => {
		const next = new Map();
		if (managed.kind === "ready") {
			for (const row of managed.rows) {
				if (row.from !== null || row.available || !row.fixed) continue;
				next.set(row.thing, { thing: row.thing, kind: row.kind, name: row.name });
			}
		}
		publishOrphans(next);
	}, [managed]);
	return null;
}

/** The Entries app (`EntriesApp`), at the owner's page: entries left behind, then the other entries in Global. */
export function EntriesAppView(_props: AppProps) {
	const { t } = useMessages(messages);
	const me = useMe();
	return (
		<TitledPage Icon={LayersIcon} subtitle={t("subtitle")} title={t("title")}>
			{me?.kind === "person" && me.owner ? (
				<OwnerEntries />
			) : (
				<RowNote data={{ "data-roam-entries-only-owners": "" }}>{t("onlyOwners")}</RowNote>
			)}
		</TitledPage>
	);
}

/** One confirmation of the entries page: the thing to remove and the name it showed, or all left behind. */
type Confirming =
	| { readonly kind: "one"; readonly thing: ThingId; readonly name: string }
	| { readonly kind: "all"; readonly things: readonly ThingId[] };

/** The owner's Entries page: remove entries left behind by uninstalled plugins, and open the other entries. */
function OwnerEntries() {
	const { t } = useMessages(messages);
	const names = useNames();
	const icon = useKindIcon();
	const links = useLinks();
	const pi = useGlobalId();
	const managed = useManagedThings(pi ?? PI_WORKSPACE);
	const board = useHeld(RoamThingsBoard, BOARD_PARAMS, NO_READ);
	const boardRef = board.kind === "ready" ? board.held.plain : undefined;
	const [confirming, setConfirming] = useState<Confirming | undefined>(undefined);

	if (managed.kind === "loading" || (pi === undefined && managed.kind !== "failed")) {
		return (
			<RowList>
				<RowNote data={{ "data-roam-entries-loading": "" }}>{t("loading")}</RowNote>
			</RowList>
		);
	}
	if (managed.kind === "failed") {
		return <ErrorLine text={managed.error ?? t("loadFailed")} />;
	}
	if (managed.kind === "unavailable") {
		return <RowNote>{managed.why ?? t("notAvailable")}</RowNote>;
	}
	const rows = managed.rows.filter((row) => row.from === null);
	const orphans = rows
		.filter((row) => !row.available)
		.sort((a, b) => names.thing(a.kind, a.name).localeCompare(names.thing(b.kind, b.name)));
	const others = rows
		.filter((row) => row.available)
		.sort((a, b) => names.thing(a.kind, a.name).localeCompare(names.thing(b.kind, b.name)));
	const home = (thing: ThingId) => {
		if (pi !== undefined) links.open({ kind: "thing", workspace: pi, thing }, { kind: "settings" });
	};
	const boardError =
		board.kind === "failed" ? (
			<ErrorLine text={board.error} />
		) : board.kind === "unavailable" ? (
			<RowNote>{board.why ?? t("notAvailable")}</RowNote>
		) : null;
	return (
		<>
			<RowHeading>{t("leftBehindTitle")}</RowHeading>
			<RowNote
				data={{ "data-roam-entries-left-note": "" }}
				end={
					orphans.length === 0 || boardRef === undefined ? undefined : (
						<Button
							data-roam-entries-clear-all=""
							density="compact"
							hierarchy="tertiary"
							onClick={() => setConfirming({ kind: "all", things: orphans.map((row) => row.thing) })}
							type="button"
						>
							{t("deleteAll", orphans.length)}
						</Button>
					)
				}
			>
				{t("leftBehindNote")}
			</RowNote>
			{boardError}
			{orphans.length === 0 ? (
				<RowNote data={{ "data-roam-entries-empty": "" }}>{t("leftBehindEmpty")}</RowNote>
			) : (
				<RowList>
					{orphans.map((row) => {
						const RowIcon = icon(row.kind);
						const shown = names.thing(row.kind, row.name);
						return (
							<ValueRow
								Icon={RowIcon}
								control={
									<Button
										data-roam-entry-delete={row.thing}
										density="compact"
										disabled={boardRef === undefined}
										hierarchy="tertiary"
										onClick={() => setConfirming({ kind: "one", thing: row.thing, name: shown })}
										type="button"
									>
										{t("remove")}
									</Button>
								}
								data={{
									"data-roam-entry-row": row.thing,
									...(row.fixed ? { "data-roam-entry-fixed": "" } : {}),
								}}
								description={`${row.kind} · ${t("pluginGone")}${row.fixed ? ` · ${t("seeded")}` : ""}`}
								key={row.thing}
								label={shown}
							/>
						);
					})}
				</RowList>
			)}
			<RowHeading>{t("otherTitle")}</RowHeading>
			<RowNote data={{ "data-roam-entries-other-note": "" }}>{t("otherNote")}</RowNote>
			{others.length > 0 ? (
				<RowList>
					{others.map((row) => (
						<ChoiceRow
							data={{ "data-roam-other-row": row.thing }}
							end={<ChevronRightIcon />}
							Icon={icon(row.kind)}
							key={row.thing}
							name={names.thing(row.kind, row.name)}
							onChoose={() => home(row.thing)}
						/>
					))}
				</RowList>
			) : null}
			{confirming !== undefined && boardRef !== undefined ? (
				<ConfirmSheet
					act={t("remove")}
					data={{ "data-roam-entries-confirm": confirming.kind }}
					onClose={() => setConfirming(undefined)}
					onConfirm={async (ctx) => {
						const things = confirming.kind === "all" ? confirming.things : [confirming.thing];
						for (const thing of things) await boardRef.remove({ thing }, ctx);
					}}
					text={t("removeText")}
					title={
						confirming.kind === "all"
							? t("deleteAllTitle", confirming.things.length)
							: t("removeTitle", confirming.name)
					}
				/>
			) : null}
		</>
	);
}
