// The Artideck panel: the embedded Artideck viewer for a session's artifacts, with a tab per artifact the session
// has waiting or checked. The viewer is served through Pi Roam's own origin, so it works from any device that reaches
// the Pi.

import { SIGN_IN_STORAGE } from "@earendil-works/pi-roam/v1";
import { ErrorLine, NotAvailable, useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { SidePartProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { useEffect, useState } from "react";
import { artideckEmbedPath } from "./artideck-session-header.tsx";
import { type ArtideckArtifact, ArtideckSession, type ArtideckWaiting } from "./contract.ts";
import { messages } from "./messages.ts";
import type { ArtideckPaneSpot } from "./pane.ts";
import { roamArtideckPlugin } from "./plugin.ts";
import styles from "./roam-artideck.module.css";

/** The route the page calls with its bearer sign-in to set the cookie native iframe requests carry. */
const AUTH_PATH = roamArtideckPlugin.route("auth");

/** Whether the panel's iframe can authenticate: loading, ready once the cookie is set, or failed. */
function useArtideckAuth(enabled: boolean): "loading" | "ready" | "failed" {
	const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
	useEffect(() => {
		if (!enabled) return;
		let cancelled = false;
		let token: string | null = null;
		try {
			token = localStorage.getItem(SIGN_IN_STORAGE);
		} catch {
			token = null;
		}
		if (token === null) {
			setState("failed");
			return;
		}
		void fetch(AUTH_PATH, {
			method: "POST",
			headers: { authorization: `Bearer ${token}` },
			credentials: "same-origin",
		})
			.then((response) => {
				if (!cancelled) setState(response.ok ? "ready" : "failed");
			})
			.catch(() => {
				if (!cancelled) setState("failed");
			});
		return () => {
			cancelled = true;
		};
	}, [enabled]);
	return state;
}

/** What the pane reads of the session's Artideck activity. */
const READ = ["waiting", "artifacts"] as const;

/** One artifact in the panel: its slug, title, proxied embed path, and whether it waits for the person. */
export type ArtideckPanelItem = {
	readonly artifact: string;
	readonly title: string;
	readonly embedPath: string;
	readonly waiting: boolean;
	readonly count: number;
};

/** The panel's artifacts: waiting first, then the recent checked ones, one entry per artifact. */
export function artideckPanelItems(
	waiting: readonly ArtideckWaiting[],
	artifacts: readonly ArtideckArtifact[],
): ArtideckPanelItem[] {
	const byArtifact = new Map<string, ArtideckPanelItem>();
	for (const artifact of artifacts) {
		byArtifact.set(artifact.artifact, {
			artifact: artifact.artifact,
			title: artifact.title,
			embedPath: artideckEmbedPath(artifact),
			waiting: false,
			count: 0,
		});
	}
	for (const entry of waiting) {
		const existing = byArtifact.get(entry.artifact);
		byArtifact.set(entry.artifact, {
			artifact: entry.artifact,
			title: entry.title.length > 0 ? entry.title : (existing?.title ?? entry.artifact),
			embedPath: existing?.embedPath ?? artideckEmbedPath(entry),
			waiting: true,
			count: entry.count,
		});
	}
	const out: ArtideckPanelItem[] = [];
	const seen = new Set<string>();
	for (const entry of waiting) {
		const item = byArtifact.get(entry.artifact);
		if (item !== undefined && !seen.has(item.artifact)) {
			out.push(item);
			seen.add(item.artifact);
		}
	}
	for (const artifact of artifacts) {
		const item = byArtifact.get(artifact.artifact);
		if (item !== undefined && !seen.has(item.artifact)) {
			out.push(item);
			seen.add(item.artifact);
		}
	}
	return out;
}

/** The Artideck panel: the session's waiting and checked artifacts, its current one embedded below. */
export function ArtideckPaneView({ session, route }: SidePartProps<ArtideckPaneSpot | undefined>) {
	const { t } = useMessages(messages);
	const held = useHeld(ArtideckSession, { session }, READ);
	const auth = useArtideckAuth(held.kind === "ready");
	switch (held.kind) {
		case "loading":
			return null;
		case "unavailable":
			return <NotAvailable />;
		case "failed":
			return <ErrorLine text={held.error} />;
		case "ready":
			if (auth !== "ready") {
				return (
					<div className={styles.empty}>
						<p className={styles.muted}>{auth === "failed" ? t("authFailed") : t("loading")}</p>
					</div>
				);
			}
			return (
				<ArtideckPaneContent
					artifacts={held.held.data.artifacts}
					initialArtifact={route.value?.artifact}
					waiting={held.held.data.waiting}
				/>
			);
	}
}

/** The panel content: a tab per artifact and the embedded viewer for the active one. */
export function ArtideckPaneContent({
	waiting,
	artifacts,
	initialArtifact,
}: {
	readonly waiting: readonly ArtideckWaiting[];
	readonly artifacts: readonly ArtideckArtifact[];
	readonly initialArtifact?: string;
}) {
	const { t } = useMessages(messages);
	const [picked, setPicked] = useState<string | undefined>(undefined);
	const items = artideckPanelItems(waiting, artifacts);
	const preferred = picked ?? initialArtifact;
	const active = items.find((item) => item.artifact === preferred) ?? items[0];
	return (
		<div className={styles.pane} data-roam-artideck-pane="">
			{items.length > 1 ? (
				<div aria-label={t("paneTitle")} className={styles.tabs} role="tablist">
					{items.map((item) => (
						<button
							aria-selected={item.artifact === active?.artifact}
							className={styles.tab}
							data-roam-artideck-tab={item.artifact}
							data-roam-artideck-tab-waiting={item.waiting ? "" : undefined}
							key={item.artifact}
							onClick={() => setPicked(item.artifact)}
							role="tab"
							type="button"
						>
							{item.count > 0 ? `${item.title} · ${item.count}` : item.title}
						</button>
					))}
				</div>
			) : null}
			{active === undefined ? (
				<div className={styles.empty}>
					<p className={styles.muted}>{t("noArtifacts")}</p>
				</div>
			) : (
				<iframe
					allow="clipboard-read; clipboard-write"
					className={styles.frame}
					data-roam-artideck-frame={active.artifact}
					src={active.embedPath}
					title={active.title}
				/>
			)}
		</div>
	);
}
