// The saved-secrets page: the owner's list of secrets the agents remember, by scope, place and lifetime. Only
// metadata is read from the server; values stay encrypted in Pi's vault and are never sent here. The owner can
// remove a remembered secret.

import { Button, ButtonLink, Card, Heading, Stack, Text } from "@earendil-works/elanor-react";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import type { AppProps } from "@earendil-works/pi-roam/v1/web";
import {
	ArrowBackIcon,
	ErrorLine,
	homePath,
	RefreshIcon,
	useAction,
	useHeld,
	useLinkHref,
	useLinks,
	useMe,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useRoute } from "@earendil-works/pi-roam/v1/web/kit";
import { type ReactNode, useEffect, useState } from "react";
import { type SavedSecret, type SecretLifetime, type SecretScope, SecretsBoard } from "./contract.ts";
import { messages } from "./messages.ts";
import styles from "./secrets-app.module.css";

const NO_READ = [] as const;
const SCOPE_LABEL: Readonly<Record<SecretScope, "scopeConversation" | "scopeProject" | "scopeGlobal">> = {
	conversation: "scopeConversation",
	project: "scopeProject",
	global: "scopeGlobal",
};
const LIFETIME_LABEL: Readonly<
	Record<SecretLifetime, "lifetimeOnce" | "lifetime10m" | "lifetime1d" | "lifetime1mo" | "lifetimeForever">
> = {
	once: "lifetimeOnce",
	"10m": "lifetime10m",
	"1d": "lifetime1d",
	"1mo": "lifetime1mo",
	forever: "lifetimeForever",
};

function rowKey(row: SavedSecret): string {
	return `${row.scope}|${row.workspace}|${row.name}`;
}

function expiryText(row: SavedSecret, t: (key: "savedOnUse" | "savedNeverExpires") => string): string {
	if (row.expiresAt === null) return row.lifetime === "once" ? t("savedOnUse") : t("savedNeverExpires");
	return new Date(row.expiresAt).toLocaleString();
}

export type SavedSecretsScreenProps = {
	readonly rows: readonly SavedSecret[] | undefined;
	readonly loading: boolean;
	readonly refreshing: boolean;
	readonly removing: boolean;
	readonly error: string | undefined;
	readonly actionError: string | undefined;
	readonly onRefresh: () => void;
	readonly onRemove: (row: SavedSecret) => Promise<boolean>;
};

/** The saved-secrets page's content: title, refresh, loading/empty/error states and rows with remove. */
export function SavedSecretsScreen({
	rows,
	loading,
	refreshing,
	removing,
	error,
	actionError,
	onRefresh,
	onRemove,
}: SavedSecretsScreenProps) {
	const { t } = useMessages(messages);
	const [confirming, setConfirming] = useState<string | undefined>(undefined);
	const busy = refreshing || removing;

	const confirmRemove = async (row: SavedSecret) => {
		setConfirming(undefined);
		await onRemove(row);
	};

	return (
		<Stack align="stretch" gap="large">
			<div className={styles.header}>
				<div className={styles.headingGroup}>
					<Heading level={1} size={3}>
						{t("savedTitle")}
					</Heading>
					<Text className={styles.subtitle}>{t("savedSubtitle")}</Text>
					{rows !== undefined && (
						<Text className={styles.count} data-secrets-count={rows.length}>
							{t("savedCount", rows.length)}
						</Text>
					)}
				</div>
				<Stack className={styles.actions} direction="row" gap="small">
					<Button
						className={styles.refreshButton}
						data-secrets-refresh=""
						disabled={loading || busy}
						hierarchy="tertiary"
						iconStart={<RefreshIcon />}
						onClick={onRefresh}
						pending={refreshing}
						type="button"
					>
						{t(refreshing ? "savedRefreshing" : "savedRefresh")}
					</Button>
				</Stack>
			</div>
			{error !== undefined && (
				<div className={styles.actionError}>
					<Stack align="start" gap="small">
						<ErrorLine text={error} />
						<Button data-secrets-retry="" density="compact" onClick={onRefresh} type="button">
							{t("savedRetry")}
						</Button>
					</Stack>
				</div>
			)}
			{rows === undefined && loading ? (
				<Card className={styles.card}>
					<Text className={styles.loading} data-secrets-loading="">
						{t("savedLoading")}
					</Text>
				</Card>
			) : rows === undefined ? null : rows.length === 0 ? (
				<Card className={styles.card}>
					<div className={styles.empty} data-secrets-empty="">
						<Text>{t("savedEmpty")}</Text>
						<Text className={styles.subtitle}>{t("savedEmptyHint")}</Text>
					</div>
				</Card>
			) : (
				<>
					{actionError !== undefined && <ErrorLine text={actionError} />}
					<Card className={styles.card}>
						<div className={styles.list}>
							{rows.map((row) => {
								const key = rowKey(row);
								const open = confirming === key;
								return (
									<div className={styles.row} data-secret-row={key} key={key}>
										<div className={styles.rowMain}>
											<div className={styles.rowTitle}>
												<Text className={styles.name} data-secret-row-name="">
													{row.name}
												</Text>
												<span className={styles.badge} data-secret-row-scope={row.scope}>
													{t(SCOPE_LABEL[row.scope])}
												</span>
											</div>
											<div className={styles.meta}>
												{row.scope !== "global" && row.location !== "" && (
													<span className={styles.metaItem} data-secret-row-location="">
														{row.location}
													</span>
												)}
												<span className={styles.metaItem}>
													<span className={styles.metaLabel}>{t("savedLifetime")}</span>
													<span data-secret-row-lifetime={row.lifetime}>
														{t(LIFETIME_LABEL[row.lifetime])}
													</span>
												</span>
												<span className={styles.metaItem}>
													<span className={styles.metaLabel}>{t("savedExpires")}</span>
													<span
														data-secret-row-expiry={
															row.expiresAt === null ? "none" : String(row.expiresAt)
														}
													>
														{expiryText(row, t)}
													</span>
												</span>
											</div>
										</div>
										{open ? (
											<div className={styles.confirm} data-secret-confirm={key}>
												<Text>{t("savedRemoveConfirm")}</Text>
												<Stack direction="row" gap="small">
													<Button
														data-secret-remove-cancel=""
														disabled={removing}
														hierarchy="tertiary"
														onClick={() => setConfirming(undefined)}
														type="button"
													>
														{t("savedRemoveCancel")}
													</Button>
													<Button
														data-secret-remove-confirm=""
														disabled={removing}
														onClick={() => void confirmRemove(row)}
														pending={removing}
														type="button"
													>
														{t("savedRemoveYes")}
													</Button>
												</Stack>
											</div>
										) : (
											<Button
												data-secret-remove=""
												density="compact"
												disabled={busy}
												hierarchy="tertiary"
												onClick={() => setConfirming(key)}
												type="button"
											>
												{t("savedRemove")}
											</Button>
										)}
									</div>
								);
							})}
						</div>
					</Card>
				</>
			)}
		</Stack>
	);
}

/** The saved-secrets app: owners see the page; others see why not. */
export function SecretsAppView(_props: AppProps) {
	const { t } = useMessages(messages);
	const me = useMe();
	if (me === undefined) return null;
	if (me.kind !== "person" || !me.owner) {
		return (
			<SecretsPage away="not-owner">
				<div className={styles.empty}>
					<Text>{t("savedOnlyOwners")}</Text>
				</div>
			</SecretsPage>
		);
	}
	return <OwnerBoard />;
}

function OwnerBoard() {
	const { t } = useMessages(messages);
	const board = useHeld(SecretsBoard, {}, NO_READ);
	const boardRef = board.kind === "ready" ? board.held.plain : undefined;
	const load = useAction(boardRef);
	const remove = useAction(boardRef);
	const [rows, setRows] = useState<SavedSecret[] | undefined>(undefined);
	const [loadError, setLoadError] = useState<string | undefined>(undefined);
	const [actionError, setActionError] = useState<string | undefined>(undefined);

	useEffect(() => {
		if (boardRef === undefined) return;
		let cancelled = false;
		void load
			.run((ctx) => boardRef.list({}, ctx))
			.then((result) => {
				if (cancelled) return;
				if (result.kind === "done") {
					setRows(result.value);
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
			<SecretsPage>
				<Card className={styles.card}>
					<Text className={styles.loading} data-secrets-loading="">
						{t("savedLoading")}
					</Text>
				</Card>
			</SecretsPage>
		);
	}
	if (board.kind === "failed") {
		return (
			<SecretsPage>
				<div className={styles.empty}>
					<ErrorLine text={board.error} />
				</div>
			</SecretsPage>
		);
	}
	if (board.kind === "unavailable") {
		return (
			<SecretsPage>
				<div className={styles.empty}>
					<Text>{board.why ?? t("savedNotAvailable")}</Text>
				</div>
			</SecretsPage>
		);
	}

	const onRefresh = () => {
		if (boardRef === undefined || load.pending || remove.pending) return;
		void load
			.run((ctx) => boardRef.list({}, ctx))
			.then((result) => {
				if (result.kind === "done") {
					setRows(result.value);
					setLoadError(undefined);
				} else if (result.kind === "failed") {
					setLoadError(result.error);
				}
			});
	};

	const onRemove = async (row: SavedSecret): Promise<boolean> => {
		if (boardRef === undefined) return false;
		const result = await remove.run(async (ctx) => {
			const removed = await boardRef.remove({ scope: row.scope, workspace: row.workspace, name: row.name }, ctx);
			if (!removed) return false;
			return await boardRef.list({}, ctx);
		});
		if (result.kind === "done") {
			if (result.value === false) {
				setActionError(t("savedRemoveFailed"));
				return false;
			}
			setRows(result.value);
			setActionError(undefined);
			return true;
		}
		if (result.kind === "failed") setActionError(result.error);
		else setActionError(t("savedActionBusy"));
		return false;
	};

	return (
		<SecretsPage>
			<SavedSecretsScreen
				actionError={actionError}
				error={loadError}
				loading={rows === undefined}
				onRefresh={onRefresh}
				onRemove={onRemove}
				refreshing={load.pending}
				removing={remove.pending}
				rows={rows}
			/>
		</SecretsPage>
	);
}

/** The app's top-left back control: back to Coding on the current target, or Home at home. */
function SecretsBackButton() {
	const { t } = useMessages(messages);
	const route = useRoute();
	const links = useLinks();
	const href = useLinkHref();
	if (route.kind === "target" || route.kind === "at") {
		return (
			<Button
				data-secrets-back=""
				density="compact"
				hierarchy="tertiary"
				iconStart={<ArrowBackIcon />}
				onClick={() => links.open(route.target, { kind: "app", app: CodingApp })}
				type="button"
			>
				{t("savedBack")}
			</Button>
		);
	}
	return (
		<ButtonLink
			data-secrets-back=""
			density="compact"
			hierarchy="tertiary"
			href={href(homePath([]))}
			iconStart={<ArrowBackIcon />}
		>
			{t("savedBack")}
		</ButtonLink>
	);
}

/** The app page: the top-left back control and the centered content column. */
function SecretsPage({ children, away }: { readonly children: ReactNode; readonly away?: string }) {
	return (
		<main className={styles.page} data-secrets-app="" data-secrets-away={away}>
			<div className={styles.backBar}>
				<SecretsBackButton />
			</div>
			<div className={styles.app} data-selectable="">
				{children}
			</div>
		</main>
	);
}
