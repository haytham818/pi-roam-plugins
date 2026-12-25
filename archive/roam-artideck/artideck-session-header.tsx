// The session header's Artideck item: a compact link to what waits for the person, else to the latest artifact the
// agent checked in this session. A click opens the Artideck panel in the session's side area; without one, the link
// opens the same proxied artifact page.

import type { SessionId } from "@earendil-works/pi-roam/v1";
import { useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useSessionSide } from "@earendil-works/pi-roam/v1/web/transcript";
import { type ArtideckArtifact, ArtideckSession, type ArtideckWaiting } from "./contract.ts";
import { messages } from "./messages.ts";
import { ArtideckPane } from "./pane.ts";
import styles from "./roam-artideck.module.css";

/** What the item reads of the session's Artideck activity. */
const READ = ["waiting", "artifacts"] as const;

/** The path of Artideck's embed page for `entry` on Pi Roam's origin, with the `panel` flag. */
export function artideckEmbedPath(entry: {
	readonly artifact: string;
	readonly url?: string;
	readonly project?: string;
}): string {
	const [type = "document", slug = entry.artifact] = entry.artifact.split("/");
	let id = slug;
	if (entry.url !== undefined && entry.url.length > 0) {
		try {
			const parsed = new URL(entry.url, "http://artideck.invalid");
			const match = /^\/(?:embed\/)?([a-z]+)\/([\w-]+)\/?$/.exec(parsed.pathname);
			if (match !== null && match[1] === type && match[2] !== undefined) id = match[2];
		} catch {
			// Keep the slug when the stored URL is not parseable.
		}
	}
	const query = ["panel"];
	if (entry.project !== undefined && entry.project.length > 0) {
		query.push(`project=${encodeURIComponent(entry.project)}`);
	}
	return `/embed/${encodeURIComponent(type)}/${encodeURIComponent(id)}?${query.join("&")}`;
}

/** The session header item: the waiting link, else the latest checked artifact's link, else nothing. */
export function ArtideckSessionHeader({ session }: { readonly session: SessionId }) {
	const held = useHeld(ArtideckSession, { session }, READ);
	if (held.kind !== "ready") return null;
	return <ArtideckHeaderLink artifacts={held.held.data.artifacts} waiting={held.held.data.waiting} />;
}

/** The link the header item draws for one session's Artideck activity; nothing when there is none. */
export function ArtideckHeaderLink({
	waiting,
	artifacts,
}: {
	readonly waiting: readonly ArtideckWaiting[];
	readonly artifacts: readonly ArtideckArtifact[];
}) {
	const { t } = useMessages(messages);
	const side = useSessionSide();
	const firstWaiting = waiting[0];
	const latest = artifacts[0];
	const entry = firstWaiting ?? latest;
	if (entry === undefined) return null;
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
			href={artideckEmbedPath(entry)}
			onClick={(event) => {
				if (
					side === undefined ||
					event.defaultPrevented ||
					event.button !== 0 ||
					event.metaKey ||
					event.ctrlKey ||
					event.shiftKey ||
					event.altKey
				) {
					return;
				}
				event.preventDefault();
				side.open(ArtideckPane, { artifact: entry.artifact });
			}}
			title={title}
		>
			{title}
		</a>
	);
}
