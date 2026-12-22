// The roam-todos server facet: each session's task list kept in the server's store (`TodoStore`, a document of its
// own), and `Todos` served to the people's pages (Read) and to the session's worker (every tick, the agents' tool's
// write).

import {
	type Admission,
	type Admit,
	allow,
	constant,
	defineFacet,
	deny,
	type PiRoamPrincipal,
	type Watchable,
} from "@earendil-works/pi-roam/v1";
import { callerKey, SessionAccess } from "@earendil-works/pi-roam/v1/server";
import { Todos } from "./contract.ts";
import { TodoDoc, TodoStore } from "./own.ts";

/** What `Todos`' admission allows with: the ticks granted out of `Todos`' one tick, `read` (the agent thing's name). */
type Grant = Record<never, never> & { readonly granted?: "read"[] };

/** Every tick of `Todos`, as the worker of the session and the server hold it. */
const ALL: Admission<Grant> = allow({ granted: ["read"] });

/**
 * `Todos`' admission: a person let in on session `session`'s agent thing (`SessionAccess`, live: the tick's name is the
 * agent thing's Read's, so every tick that gives Read gives `items`), the session's own worker (every tick), the
 * server.
 */
const admitTodos: Admit<typeof Todos, PiRoamPrincipal> = ({ session }, principal, self) => {
	switch (principal.kind) {
		case "server":
			return constant(ALL);
		case "worker":
			return constant(
				principal.session === session ? ALL : deny("roam-todos: a worker reaches no other session's task list"),
			);
		case "person": {
			const { answer } = self.get(SessionAccess, { session, callerKey: callerKey(principal) });
			const live: Watchable<Admission<Grant>> = self.derive(
				[answer],
				([given]): Admission<Grant> =>
					given === null
						? deny("roam-todos: no access to this session")
						: allow({ granted: given.ticks.includes("read") ? ["read"] : [] }),
			);
			return live;
		}
	}
};

export default defineFacet((host) => {
	host.serve(TodoStore, (_params, self) => {
		const stored = self.document(TodoDoc);
		return {
			lists: stored,
			set: async ({ session, items }, ctx) => {
				await stored.change(
					session,
					(draft) => {
						draft.items = items;
					},
					ctx,
				);
				return { items };
			},
		};
	});
	host.serve(
		Todos,
		({ session }, _principal, _admitted, self) => {
			// One store for the whole server, shared by every caller's `Todos`: the list a session's worker wrote, a
			// person in that session reads. The session's entry pinned while this object lives.
			const store = self.get(TodoStore, {});
			const entry = store.lists.at(session);
			const items = self.derive([entry], ([{ items: list }]) => list);
			return {
				items: () => items,
				set: ({ items: next }, ctx) => store.set({ session, items: next }, ctx),
			};
		},
		{ admit: admitTodos },
	);
});
