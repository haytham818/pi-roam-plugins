// The roam-todos worker facet: the agents' `write` tool under the todo kind's namespace, with a prompt section saying
// when to keep the list. The list itself lives on the server (`Todos`, `server.ts`): the tool asks it, as the session's
// own worker.

import { contribute, defineFacet, invalid, obj, type SessionId } from "@earendil-works/pi-roam/v1";
import { chord, defineExtension, section, WorkerRuntime } from "@earendil-works/pi-roam/v1/worker";
import { answered, defineTool, HarnessPlugins, thingTools } from "@earendil-works/pi-roam/v1/worker/harness";
import { MAX_TODOS, TODOS_NAMESPACE, TODOS_TOOL, TodoAnswer, TodoKind, TodoList, Todos } from "./contract.ts";
import { roamTodosPlugin } from "./plugin.ts";

/** What the model is told about the task list (English: prompts are never translated). */
const TODOS_TEXT =
	`A task list for this session is available in code mode under \`${TODOS_NAMESPACE}\` ` +
	`(\`api("${TODOS_NAMESPACE}")\`): \`${TODOS_TOOL}({ items: [{ text, status }] })\` writes the whole list, which ` +
	"the person sees above their message box. Each item's `status` is `pending`, `in_progress` (one at a time) or " +
	"`done`. For a task of several steps, write the list before you start, then write it again as each step starts " +
	"and finishes; mark every item `done` once it really is. Skip it for a task of one step.";

const INSTRUCTIONS =
	"write sets the session's whole task list at once, in order: every call replaces what stood before, so send the " +
	"items written so far with the one under way marked `in_progress`, and the finished ones marked `done`. Keep each " +
	`\`text\` to a short line in the person's language, and the list at most ${MAX_TODOS} items. An empty list ` +
	"(`{ items: [] }`) takes the list away.";

/** The tool: writes the session's whole task list (`Todos.set`), answering it as it stands. */
function writeTool(session: SessionId) {
	return defineTool({
		name: "write",
		description:
			"Sets this session's task list, which the person sees above their message box: `items` is the whole list, in " +
			"order, each `{ text, status }` with status `pending`, `in_progress` (one at a time) or `done`. Write it " +
			"before starting a task of several steps, and again as each step starts and finishes; `{ items: [] }` " +
			"clears it. Answers `{ items }`, the list as it stands.",
		parameters: obj({ items: TodoList }),
		structuredOutputSchema: TodoAnswer,
		execute: async ({ items }, _api, context) => {
			// The schema is the model's own reading: the call is checked here too.
			if (items.length > MAX_TODOS)
				throw invalid("args", `roam-todos: at most ${MAX_TODOS} items in one list, this one has ${items.length}`);
			return answered(await chord(async (ctx) => (await ctx.get(Todos, { session })).set({ items }, ctx), context));
		},
	});
}

export default defineFacet((host) => {
	contribute(host, roamTodosPlugin.id("agent"), (self) => {
		const session = self.registry(WorkerRuntime).value.session;
		thingTools(self, TodoKind, {
			description: "Session task list: what the person sees above their message box.",
			instructions: INSTRUCTIONS,
			tools: () => [writeTool(session)],
		});
		self.contribute(HarnessPlugins, [
			defineExtension({
				name: roamTodosPlugin.id("agent"),
				sections: [section("roam-todos", () => TODOS_TEXT)],
			}),
		]);
	});
});
