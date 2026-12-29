// Replaces the ChoiceRow component token with the things plugin's row, and adds Delete (and Rename) to the row
// menu of an entry left behind by an uninstalled plugin. Rows elsewhere stay the same as the built-in choice row.

import { IconButton } from "@earendil-works/elanor-react";
import type { ThingId } from "@earendil-works/pi-roam/v1";
import {
	ActionRow,
	ConfirmSheet,
	DeleteIcon,
	EditIcon,
	LayersIcon,
	Menu,
	MoreHorizIcon,
	RowList,
	RowSheet,
	useHeld,
	useMessages,
	useNames,
	useNarrowViewport,
	usePopup,
} from "@earendil-works/pi-roam/v1/web";
import type { ChoiceRowProps, More } from "@earendil-works/pi-roam/v1/web/kit";
import {
	type ComponentType,
	type CSSProperties,
	type ReactElement,
	type ReactNode,
	useState,
	useSyncExternalStore,
} from "react";
import styles from "./choice-row.module.css";
import { RoamThingsBoard } from "./contract.ts";
import { messages } from "./messages.ts";
import { type OrphanEntry, orphanEntries, subscribeOrphans } from "./orphans.ts";

/** The row's menu action as the things plugin hands it over: `More`, plus its anchored menu on desktop. */
type RowMore = More & {
	readonly Icon?: ComponentType;
	readonly renderMenu?: (trigger: ReactElement) => ReactNode;
};

/** No params: one shared hold of the owner's board. */
const BOARD_PARAMS = {} as const;
/** No member read: the board is called through `useAction`. */
const NO_READ = [] as const;

/** The ChoiceRow token's implementation: the built-in row, with the orphan entry menu on rows left behind. */
export function EnhancedChoiceRow({
	Icon,
	name,
	description,
	end,
	onChoose,
	href,
	current,
	depth,
	disabled,
	more,
	data,
}: ChoiceRowProps) {
	const narrow = useNarrowViewport();
	const orphans = useSyncExternalStore(subscribeOrphans, orphanEntries, orphanEntries);
	const spot = data?.["data-things-row"] ?? data?.["data-things-kind-item"];
	const target = spot === undefined ? undefined : orphans.get(spot as ThingId);
	const shared = {
		className: styles.row,
		"data-narrow": narrow ? "" : undefined,
		"data-more": more === undefined ? undefined : "",
		"data-iconless": Icon === undefined ? "" : undefined,
		"data-current": current === true ? "" : undefined,
		"aria-current": current === true ? ("true" as const) : undefined,
		style: depth === undefined ? undefined : ({ "--row-depth": depth } as CSSProperties),
		...data,
	} as const;
	const content = (
		<>
			{Icon === undefined ? null : (
				<span className={styles.icon}>
					<Icon />
				</span>
			)}
			<Label description={description} label={name} />
			<span className={styles.end}>{end}</span>
		</>
	);
	return (
		<li className={styles.item}>
			{href !== undefined ? (
				<a {...shared} href={href}>
					{content}
				</a>
			) : (
				<button {...shared} disabled={disabled} onClick={onChoose} type="button">
					{content}
				</button>
			)}
			{more === undefined ? null : target === undefined ? (
				<BuiltinMore more={more as RowMore} />
			) : (
				<OrphanMore Icon={Icon} fallback={more as RowMore} target={target} />
			)}
		</li>
	);
}

/** A row's label, with its muted line under it when given. */
function Label({ label, description }: { readonly label: ReactNode; readonly description: ReactNode | undefined }) {
	if (description === undefined) return <span className={styles.label}>{label}</span>;
	return (
		<span className={styles.labelLines}>
			<span className={styles.label}>{label}</span>
			<span className={styles.description}>{description}</span>
		</span>
	);
}

/** The built-in ⋯: its own sheet or menu, with no change for ordinary rows. */
function BuiltinMore({ more }: { readonly more: RowMore }) {
	const Icon = more.Icon ?? MoreHorizIcon;
	const trigger = (
		<IconButton
			aria-label={more.label}
			className={styles.more}
			density="compact"
			hierarchy="tertiary"
			onClick={more.renderMenu === undefined ? more.onChoose : undefined}
			{...more.data}
		>
			<Icon />
		</IconButton>
	);
	return more.renderMenu === undefined ? trigger : more.renderMenu(trigger);
}

/**
 * The row's ⋯ for an entry left behind by an uninstalled plugin: Rename and Delete. While the board is loading or
 * unavailable, the built-in menu stands so Rename never breaks.
 */
function OrphanMore({
	target,
	Icon,
	fallback,
}: {
	readonly target: OrphanEntry;
	readonly Icon: ComponentType | undefined;
	readonly fallback: RowMore;
}) {
	const { t } = useMessages(messages);
	const names = useNames();
	const narrow = useNarrowViewport();
	const popup = usePopup();
	const board = useHeld(RoamThingsBoard, BOARD_PARAMS, NO_READ);
	const boardRef = board.kind === "ready" ? board.held.plain : undefined;
	const [dialog, setDialog] = useState<"rename" | "delete">();
	const [sheet, setSheet] = useState(false);
	const RowIcon = Icon ?? LayersIcon;
	const name = names.thing(target.kind, target.name);
	const line = t("inGlobal");

	// While the board is loading or failed, keep the built-in behaviour.
	if (boardRef === undefined) {
		const trigger = (
			<IconButton
				aria-label={fallback.label}
				className={styles.more}
				density="compact"
				hierarchy="tertiary"
				onClick={fallback.renderMenu === undefined ? fallback.onChoose : undefined}
				{...fallback.data}
			>
				<MoreHorizIcon />
			</IconButton>
		);
		return fallback.renderMenu === undefined ? trigger : fallback.renderMenu(trigger);
	}

	const triggerProps = {
		"aria-label": fallback.label,
		className: styles.more,
		density: "compact" as const,
		hierarchy: "tertiary" as const,
		...fallback.data,
	};
	const readDialog =
		dialog === "rename" ? (
			<RowSheet
				Icon={RowIcon}
				line={line}
				onClose={() => setDialog(undefined)}
				onRename={(next, ctx) => boardRef.rename({ thing: target.thing, name: next }, ctx)}
				rename="only"
				title={name}
			>
				{() => null}
			</RowSheet>
		) : dialog === "delete" ? (
			<ConfirmSheet
				act={t("remove")}
				data={{ "data-roam-entry-confirm": target.thing }}
				onClose={() => setDialog(undefined)}
				onConfirm={async (ctx) => {
					await boardRef.remove({ thing: target.thing }, ctx);
				}}
				text={t("removeText")}
				title={t("removeTitle", name)}
			/>
		) : null;

	if (narrow) {
		return (
			<>
				<IconButton {...triggerProps} onClick={() => setSheet(true)}>
					<MoreHorizIcon />
				</IconButton>
				{sheet ? (
					<RowSheet
						Icon={RowIcon}
						line={line}
						onClose={() => setSheet(false)}
						onRename={(next, ctx) => boardRef.rename({ thing: target.thing, name: next }, ctx)}
						title={name}
					>
						{({ close, rename }) => (
							<RowList>
								<ActionRow
									data={{ "data-roam-entry-rename": target.thing }}
									label={t("rename")}
									onChoose={rename}
									plain
								/>
								<ActionRow
									danger
									data={{ "data-roam-entry-delete": target.thing }}
									label={t("remove")}
									onChoose={() => {
										close();
										setSheet(false);
										setDialog("delete");
									}}
								/>
							</RowList>
						)}
					</RowSheet>
				) : null}
				{readDialog}
			</>
		);
	}
	const trigger = (
		<IconButton {...triggerProps}>
			<MoreHorizIcon />
		</IconButton>
	);
	return (
		<>
			<Menu.Root popup={popup}>
				<Menu.Trigger render={trigger} />
				<Menu.Portal>
					<Menu.Positioner align="end" sideOffset={4}>
						<Menu.Popup data-things-row-menu={target.thing}>
							<Menu.Group>
								<Menu.Item
									icon={<EditIcon />}
									onClick={() => setDialog("rename")}
									{...{ "data-roam-entry-rename": target.thing }}
								>
									{t("rename")}
								</Menu.Item>
								<Menu.Separator />
								<Menu.Item
									className={styles.dangerMenuItem}
									icon={<DeleteIcon />}
									onClick={() => setDialog("delete")}
									{...{ "data-roam-entry-delete": target.thing }}
								>
									{t("remove")}
								</Menu.Item>
							</Menu.Group>
						</Menu.Popup>
					</Menu.Positioner>
				</Menu.Portal>
			</Menu.Root>
			{readDialog}
		</>
	);
}
