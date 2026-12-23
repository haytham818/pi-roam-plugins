// The session header's Artideck item: a compact link to what waits for the person, else to the latest artifact the
// agent checked in this session. It draws nothing while the session has no Artideck activity.

import type { SessionId } from "@earendil-works/pi-roam/v1";
import { useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type ArtideckArtifact, ArtideckSession, type ArtideckWaiting, DEFAULT_LIBRARY_URL } from "./contract.ts";
import { messages } from "./messages.ts";
import styles from "./roam-artideck.module.css";

/** What the item reads of the session's Artideck activity. */
const READ = ["waiting", "artifacts", "libraryUrl"] as const;

/** The session header item: the waiting link, else the latest checked artifact's link, else nothing. */
export function ArtideckSessionHeader({ session }: { readonly session: SessionId }) {
	const held = useHeld(ArtideckSession, { session }, READ);
	if (held.kind !== "ready") return null;
	return (
		<ArtideckHeaderLink
			artifacts={held.held.data.artifacts}
			libraryUrl={held.held.data.libraryUrl}
			waiting={held.held.data.waiting}
		/>
	);
}

/** The link the header item draws for one session's Artideck activity; nothing when there is none. */
export function ArtideckHeaderLink({
	waiting,
	artifacts,
	libraryUrl,
}: {
	readonly waiting: readonly ArtideckWaiting[];
	readonly artifacts: readonly ArtideckArtifact[];
	readonly libraryUrl: string;
}) {
	const { t } = useMessages(messages);
	const firstWaiting = waiting[0];
	const latest = artifacts[0];
	if (firstWaiting === undefined && latest === undefined) return null;
	const library = libraryUrl.length > 0 ? libraryUrl : DEFAULT_LIBRARY_URL;
	const href = firstWaiting !== undefined ? library : latest!.url;
	const title =
		firstWaiting !== undefined
			? waiting.length === 1
				? t("waitingOne")
				: t("waitingCount", waiting.length)
			: t("latestArtifact", latest!.title);
	return (
		<a
			className={styles.headerLink}
			data-roam-artideck-header={firstWaiting !== undefined ? "waiting" : "checked"}
			href={href.length > 0 ? href : library}
			rel="noreferrer"
			target="_blank"
			title={title}
		>
			{title}
		</a>
	);
}
