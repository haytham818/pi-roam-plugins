// The session's task list above the composer: the composer's part (`TodosConnector`, a `below` part that draws nothing
// where it stands) carries the session's list up into the dock's place (`useTodoPlace`) through a portal, held on the
// session's worker (`Todos`, live), and `TodoList` draws it as a small card with the count of what is done.

import type { SessionId } from "@earendil-works/pi-roam/v1";
import { CheckIcon, createPortal, useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { ComposerButtonProps } from "@earendil-works/pi-roam/v1/web/transcript";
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

/** The list of session `session` as its worker holds it: nothing while it loads, is refused, or is empty. */
function SessionTodos({ session }: { readonly session: SessionId }) {
	const held = useHeld(Todos, { session }, READ);
	if (held.kind !== "ready") return null;
	const items = held.held.data.items;
	if (items.length === 0) return null;
	return <TodoList items={items} />;
}

/** A session's task list: its title with how many are done, then each item with its mark and its line. */
export function TodoList({ items }: { readonly items: readonly TodoItem[] }) {
	const { t } = useMessages(messages);
	const done = items.filter((item) => item.status === "done").length;
	return (
		<section aria-label={t("title")} className={styles.panel} data-roam-todos="">
			<header className={styles.head}>
				<span className={styles.title}>{t("title")}</span>
				<span className={styles.count}>{t("count", done, items.length)}</span>
			</header>
			<ol className={styles.items}>
				{items.map((item, at) => (
					// The list holds no ids: an item's place and words tell one from another; the list is written whole.
					<li className={styles.item} data-roam-todo={item.status} key={`${at}:${item.text}`}>
						<span aria-hidden="true" className={styles.mark}>
							{item.status === "done" ? <CheckIcon /> : null}
						</span>
						<span className={styles.text}>{item.text}</span>
						<span className={styles.status}>{statusLabel(item.status, t)}</span>
					</li>
				))}
			</ol>
		</section>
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
