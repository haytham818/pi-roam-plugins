// The Artideck Settings part: the owner sees whether the adeck command and the Pi Roam integration are there, gets
// the install command when adeck is missing, and installs or reinstalls the integration.

import { Button, Stack, Text } from "@earendil-works/elanor-react";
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
import { type ArtideckSettingsKind, type ArtideckStatus, SettingsBoard } from "./contract.ts";
import { messages } from "./messages.ts";
import styles from "./roam-artideck.module.css";

const NO_READ = [] as const;

/** What the last install attempt came to, for the part to show. */
export type InstallState =
	| { readonly kind: "idle" }
	| { readonly kind: "installed" }
	| { readonly kind: "failed"; readonly error: string };

/** The settings content: the intro, any load error, and the status and install control once loaded. */
export function ArtideckScreen({
	status,
	loading,
	installing,
	installState,
	loadError,
	readOnly,
	onInstall,
}: {
	readonly status: ArtideckStatus | undefined;
	readonly loading: boolean;
	readonly installing: boolean;
	readonly installState: InstallState;
	readonly loadError: string | undefined;
	readonly readOnly: boolean;
	readonly onInstall: () => void;
}) {
	const { t } = useMessages(messages);
	return (
		<Stack align="stretch" data-roam-artideck-settings={readOnly ? "read" : "write"} gap="medium">
			<RowNote data={{ "data-roam-artideck-intro": "" }}>{t("subtitle")}</RowNote>
			{loadError !== undefined ? <ErrorLine text={loadError} /> : null}
			{loading || status === undefined ? (
				<Text className={styles.muted} data-roam-artideck-loading="">
					{t("loading")}
				</Text>
			) : (
				<>
					<dl className={styles.statusGrid}>
						<dt>{t("cli")}</dt>
						<dd data-roam-artideck-cli={status.cli.found ? "found" : "missing"}>
							{status.cli.found ? t("cliFound", status.cli.version) : t("cliMissing")}
						</dd>
						<dt>{t("integration")}</dt>
						<dd data-roam-artideck-integration={status.integration.installed ? "installed" : "missing"}>
							{status.integration.installed
								? t("integrationInstalled", status.integration.version)
								: t("integrationMissing")}
						</dd>
						<dt>{t("piEndpoint")}</dt>
						<dd>{status.piUrl.length > 0 ? status.piUrl : t("notListening")}</dd>
					</dl>
					{!status.cli.found ? (
						<div className={styles.installHint} data-roam-artideck-install-hint="">
							<Text>{t("installHint")}</Text>
							<code className={styles.command}>{t("installCommand")}</code>
						</div>
					) : null}
					{!readOnly ? (
						<Stack align="center" direction="row" gap="small">
							<Button
								data-roam-artideck-install=""
								disabled={installing || !status.cli.found}
								onClick={onInstall}
								pending={installing}
								type="button"
							>
								{t(installing ? "installing" : status.integration.installed ? "reinstall" : "install")}
							</Button>
							{installState.kind === "installed" ? (
								<Text data-roam-artideck-installed="">{t("installed")}</Text>
							) : null}
						</Stack>
					) : null}
					{installState.kind === "failed" ? <ErrorLine text={installState.error} /> : null}
					<a data-roam-artideck-open="" href={status.libraryUrl} rel="noreferrer" target="_blank">
						{t("openLibrary")}
					</a>
				</>
			)}
		</Stack>
	);
}

/** The Settings part: owners configure Artideck; others see why not. `readOnly` offers no changes. */
export function ArtideckSettings({ readOnly }: ThingSettingsProps<typeof ArtideckSettingsKind>) {
	const { t } = useMessages(messages);
	const me = useMe();
	if (me === undefined) return null;
	if (me.kind !== "person" || !me.owner) {
		return <RowNote data={{ "data-roam-artideck-only-owners": "" }}>{t("onlyOwners")}</RowNote>;
	}
	return <OwnerView readOnly={readOnly} />;
}

function OwnerView({ readOnly }: { readonly readOnly: boolean }) {
	const { t } = useMessages(messages);
	const board = useHeld(SettingsBoard, {}, NO_READ);
	const boardRef = board.kind === "ready" ? board.held.plain : undefined;
	const load = useAction(boardRef);
	const install = useAction(boardRef);
	const [status, setStatus] = useState<ArtideckStatus | undefined>(undefined);
	const [loadError, setLoadError] = useState<string | undefined>(undefined);
	const [installState, setInstallState] = useState<InstallState>({ kind: "idle" });

	useEffect(() => {
		if (boardRef === undefined) return;
		let cancelled = false;
		void load
			.run((ctx) => boardRef.status({}, ctx))
			.then((result) => {
				if (cancelled) return;
				if (result.kind === "done") {
					setStatus(result.value);
					setLoadError(undefined);
				} else if (result.kind === "failed") {
					setLoadError(result.error);
				}
			});
		return () => {
			cancelled = true;
		};
	}, [boardRef, load.run]);

	if (board.kind === "loading") {
		return (
			<Text className={styles.muted} data-roam-artideck-loading="">
				{t("loading")}
			</Text>
		);
	}
	if (board.kind === "failed") return <ErrorLine text={board.error} />;
	if (board.kind === "unavailable") {
		return <Text className={styles.muted}>{board.why ?? t("notAvailable")}</Text>;
	}

	const onInstall = async () => {
		if (readOnly || boardRef === undefined) return;
		setInstallState({ kind: "idle" });
		const result = await install.run(async (ctx) => {
			const answer = await boardRef.installIntegration({}, ctx);
			if (answer.kind === "installed") return answer;
			throw new Error(answer.error);
		});
		if (result.kind === "done") {
			setStatus(result.value.status);
			setInstallState({ kind: "installed" });
			setLoadError(undefined);
		} else if (result.kind === "failed") {
			setInstallState({ kind: "failed", error: result.error });
		}
	};

	return (
		<ArtideckScreen
			installState={installState}
			installing={install.pending}
			loadError={loadError}
			loading={status === undefined && loadError === undefined}
			onInstall={() => void onInstall()}
			readOnly={readOnly}
			status={status}
		/>
	);
}
