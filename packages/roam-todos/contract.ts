// The roam-todos public contract: the task list a session's agent keeps for the people in it (its items and their
// statuses), the tool under the todo kind's agent form that writes it, and the object on the server the pages hold to
// show it above the composer.

import { arr, method, obj, oneOf, Server, SessionId, type Static, str } from "@earendil-works/pi-roam/v1";
import { roamTodosPlugin } from "./plugin.ts";

export { messages } from "./messages.ts";

/** Where one task stands: waiting, the one under way (at most one), or done. */
export const TodoStatus = oneOf("pending", "in_progress", "done");
export type TodoStatus = Static<typeof TodoStatus>;

/** One task of the list: what it is in a line, and where it stands. */
export const TodoItem = obj({
	text: str({ min: 1, max: 400 }),
	status: TodoStatus,
});
export type TodoItem = Static<typeof TodoItem>;

/** The most tasks one list holds. */
export const MAX_TODOS = 50;

/** A session's whole list, in the order the people read it. */
export const TodoList = arr(TodoItem, { max: MAX_TODOS });
export type TodoList = Static<typeof TodoList>;

/** What writing the list answers: the list as it stands now. */
export const TodoAnswer = obj({ items: TodoList });
export type TodoAnswer = Static<typeof TodoAnswer>;

/**
 * Session `session`'s task list, on the server (kept in the server's store, so it outlives the workers and pages that
 * write and read it): `items` is the list the page shows above the composer, live, and `set` writes it whole, as the
 * agent's `write` tool does. A person let in on the session's agent thing reads it (`SessionAccess`; the tick is named
 * like the agent thing's Read, so every tick that gives Read gives it); the session's own worker is admitted every tick
 * and writes it (`server.ts`).
 */
export const Todos = roamTodosPlugin.remote("todos", {
	version: 1,
	params: { session: SessionId },
	hostAddress: () => Server(),
	admission: obj({}),
	state: { items: TodoList },
	methods: { set: method(obj({ items: TodoList }), TodoAnswer) },
	ticks: { read: { gives: ["items"] } },
});

/**
 * The todo kind (`roam.todos.todo`): its agent form is the namespace the `write` tool lives under
 * (`roam__todos__todo`). No thing of it is made: it carries the agents' tool alone.
 */
export const TodoKind = roamTodosPlugin.thing("todo", {
	version: 1,
	ticks: {},
	input: obj({}),
});

/** The names of the tool the agents use, as installed under the kind's agent form. */
export const TODOS_TOOL = "roam__todos__todo__write";

/** The kind's agent namespace (for the prompt and tests). */
export const TODOS_NAMESPACE = "roam__todos__todo";
