// Server-only storage for roam-todos: every session's task list in one persisted keyed document, in a local object of
// the plugin (`TodoStore`, no params: shared by every caller of the server, the workers that write and the people's
// pages that read) and kept across the server's restarts.

import { keyed, method, obj, SessionId } from "@earendil-works/pi-roam/v1";
import { TodoAnswer, TodoList } from "./contract.ts";
import { roamTodosPlugin } from "./plugin.ts";

/** A document's value: one session's list, in the order the people read it. */
export const TodoEntry = obj({ items: TodoList });

/** Every session's task list, by session id; a session without an entry stands at none (`[]`). */
export const TodoDoc = roamTodosPlugin.document("list", {
	version: 1,
	schema: TodoEntry,
	keyed: true,
	persist: true,
	// One small value: a checkpoint each time keeps it a single row.
	checkpointWhen: () => true,
	initial: () => ({ items: [] }),
});

/**
 * The plugin's task lists on the server: each session's list by its id (`lists`, the document's keyed entries), and the
 * write the agents' tool makes.
 */
export const TodoStore = roamTodosPlugin.local("store", {
	version: 1,
	params: {},
	members: {
		/** Each session's list, by session id: a `[]` until the session's agent writes one. */
		lists: keyed(TodoEntry),
		/** Writes session `session`'s whole list; answers it as it stands. */
		set: method(obj({ session: SessionId, items: TodoList }), TodoAnswer),
	},
});
