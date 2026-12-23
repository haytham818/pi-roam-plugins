// The Artideck pane: a session's waiting artifacts and the recent artifacts its agent checked, with a link to the
// Artideck library.

import type { SessionId } from "@earendil-works/pi-roam/v1";
import { ErrorLine, NotAvailable, useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type ArtideckArtifact, ArtideckSession, type ArtideckWaiting, DEFAULT_LIBRARY_URL } from "./contract.ts";
import { messages } from "./messages.ts";
import styles from "./roam-artideck.module.css";

/** What the pane reads of the session's Artideck activity. */
const READ = ["waiting", "artifacts", "libraryUrl"] as const;

/** A session's Artideck artifacts and library link. */
export function ArtideckPaneView({ session }: { readonly session: SessionId }) {
	const held = useHeld(ArtideckSession, { session }, READ);
	switch (held.kind) {
		case "loading":
			return null;
		case "unavailable":
			return <NotAvailable />;
		case "failed":
			return <ErrorLine text={held.error} />;
		case "ready":
			return (
				<ArtideckPaneContent
					artifacts={held.held.data.artifacts}
					libraryUrl={held.held.data.libraryUrl}
					waiting={held.held.data.waiting}
				/>
			);
	}
}

/** The pane's content for one session's Artideck activity. */
export function ArtideckPaneContent({
	waiting,
	artifacts,
	libraryUrl,
}: {
	readonly waiting: readonly ArtideckWaiting[];
	readonly artifacts: readonly ArtideckArtifact[];
	readonly libraryUrl: string;
}) {
	const { t } = useMessages(messages);
	const library = libraryUrl.length > 0 ? libraryUrl : DEFAULT_LIBRARY_URL;
	return (
		<div className={styles.pane} data-roam-artideck-pane="">
			<div className={styles.paneHead}>
				<span className={styles.paneTitle}>{t("paneTitle")}</span>
				<a data-roam-artideck-library="" href={library} rel="noreferrer" target="_blank">
					{t("openLibrary")}
				</a>
			</div>
			{waiting.length > 0 ? (
				<section className={styles.paneSection}>
					<h3 className={styles.sectionTitle}>{t("waitingSection")}</h3>
					<ul className={styles.list}>
						{waiting.map((entry) => (
							<li
								className={styles.waitingItem}
								data-roam-artideck-waiting={entry.artifact}
								key={entry.artifact}
							>
								{t("waitingItem", entry.title, entry.count)}
							</li>
						))}
					</ul>
				</section>
			) : null}
			<section className={styles.paneSection}>
				<h3 className={styles.sectionTitle}>{t("recent")}</h3>
				{artifacts.length === 0 ? (
					<p className={styles.muted}>{t("noArtifacts")}</p>
				) : (
					<ul className={styles.list}>
						{artifacts.map((artifact) => (
							<li
								className={styles.item}
								data-roam-artideck-artifact={artifact.artifact}
								key={artifact.artifact}
							>
								<a href={artifact.url.length > 0 ? artifact.url : library} rel="noreferrer" target="_blank">
									<span className={styles.itemTitle}>{artifact.title}</span>
								</a>
								<span className={styles.type}>{artifact.type}</span>
							</li>
						))}
					</ul>
				)}
			</section>
		</div>
	);
}
