// The session's task list above the composer: the composer's part (`TodosConnector`, a `below` part that draws nothing
// where it stands) carries the session's list up into the dock's place (`useTodoPlace`) through a portal, held on the
// server (`Todos`, live), and `TodoList` draws it as a small card with the count of what is done. On a narrow viewport
// (a phone) the card folds into one line — the item under way (or the first not started), the count and a chevron —
// and opens to the whole list on a press: the room above the composer stays the composer's.

import type { SessionId } from "@earendil-works/pi-roam/v1";
import {
	CheckIcon,
	createPortal,
	ExpandLessIcon,
	ExpandMoreIcon,
	useHeld,
	useMessages,
	useNarrowViewport,
} from "@earendil-works/pi-roam/v1/web";
import type { ComposerButtonProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { useState } from "react";
import { type TodoItem, type TodoStatus, Todos } from "./contract.ts";
import { messages } from "./messages.ts";
import styles from "./todos.module.css";
import { useTodoPlace } from "./todos-dock.tsx";

/** What the list reads of the worker's object: its items. */
const READ = ["items"] as const;

/**
 * The composer's part: it draws nothing in its own place (the composer's row under the frame keeps no room for it),
 * and puts the session's task list above the composer, in the dock's place, while it is in a session.
 */
export function TodosConnector({ where }: ComposerButtonProps) {
	const place = useTodoPlace();
	const session = where.session;
	if (place === undefined || session === undefined) return null;
	return createPortal(<SessionTodos session={session} />, place);
}

/** The list of session `session` as the server holds it: nothing while it loads, is refused, or is empty. */
function SessionTodos({ session }: { readonly session: SessionId }) {
	const held = useHeld(Todos, { session }, READ);
	if (held.kind !== "ready") return null;
	const items = held.held.data.items;
	if (items.length === 0) return null;
	return <TodoList items={items} />;
}

/**
 * A session's task list: on a wide viewport its title with how many are done and every item with its mark and its
 * line; on a narrow one, one line for the item of the moment and a press that opens the whole list.
 */
export function TodoList({ items }: { readonly items: readonly TodoItem[] }) {
	const { t } = useMessages(messages);
	const narrow = useNarrowViewport();
	// Only the narrow viewport folds: a wide one keeps the list open, whatever was pressed before the window narrowed.
	const [open, setOpen] = useState(false);
	const done = items.filter((item) => item.status === "done").length;
	const count = t("count", done, items.length);
	// The line a folded card speaks for: the item under way, else the first still to do, else none (all done).
	const current =
		items.find((item) => item.status === "in_progress") ?? items.find((item) => item.status === "pending");
	const folded = narrow && !open;
	return (
		<section
			aria-label={t("title")}
			className={styles.panel}
			data-roam-todos=""
			data-roam-todos-narrow={narrow ? "" : undefined}
		>
			{narrow ? (
				<button
					aria-expanded={open}
					aria-label={open ? t("collapse") : t("expand")}
					className={styles.bar}
					data-roam-todos-toggle=""
					onClick={() => setOpen(!open)}
					type="button"
				>
					{folded ? <Mark status={current?.status ?? "done"} /> : null}
					<span className={styles.title}>{folded ? (current?.text ?? t("allDone")) : t("title")}</span>
					<span className={styles.count}>{count}</span>
					{open ? <ExpandLessIcon className={styles.chevron} /> : <ExpandMoreIcon className={styles.chevron} />}
				</button>
			) : (
				<header className={styles.head}>
					<span className={styles.title}>{t("title")}</span>
					<span className={styles.count}>{count}</span>
				</header>
			)}
			{folded ? null : (
				<ol className={styles.items}>
					{items.map((item, at) => (
						// The list holds no ids: an item's place and words tell one from another; the list is written whole.
						<li className={styles.item} data-roam-todo={item.status} key={`${at}:${item.text}`}>
							<Mark status={item.status} />
							<span className={styles.text}>{item.text}</span>
							<span className={styles.status}>{statusLabel(item.status, t)}</span>
						</li>
					))}
				</ol>
			)}
		</section>
	);
}

/** An item's mark: a ring, a ring with the dot of the one under way, or a filled ring with its check. */
function Mark({ status }: { readonly status: TodoStatus }) {
	return (
		<span aria-hidden="true" className={styles.mark} data-mark={status}>
			{status === "done" ? <CheckIcon /> : null}
		</span>
	);
}

/** An item's status in the reader's words, for a screen reader: the mark tells it to the eye. */
function statusLabel(status: TodoStatus, t: (key: "pending" | "inProgress" | "done") => string): string {
	switch (status) {
		case "pending":
			return t("pending");
		case "in_progress":
			return t("inProgress");
		case "done":
			return t("done");
	}
}
