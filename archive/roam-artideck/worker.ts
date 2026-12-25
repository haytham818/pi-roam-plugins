// The roam-artideck worker facet: the prompt section telling the agent Artideck is available, and the bash hook that
// exports this session's Artideck identity on commands that mention Artideck so artifacts are tied to the session.

import { contribute, defineFacet } from "@earendil-works/pi-roam/v1";
import { defineExtension, hook, section, ToolTask, WorkerRuntime } from "@earendil-works/pi-roam/v1/worker";
import { HarnessPlugins } from "@earendil-works/pi-roam/v1/worker/harness";
import { withArtideckEnv } from "./own.ts";
import { roamArtideckPlugin } from "./plugin.ts";

/** What the model is told about Artideck (English: prompts are never translated). */
const ARTIDECK_TEXT =
	"Artideck is available for visual and structured artifacts (artboards, documents, whiteboards, HTML benches, " +
	"slides, reports, storyboards, tables, verify pages). When a picture or structured page would decide faster than " +
	"prose, or the person asks for an artifact, use Artideck from bash with the `adeck` CLI; if the Artideck skills " +
	"are installed, follow the `artifacts` skill's format rules. Start with `adeck start --background " +
	"--project-dir <folder> --artifact <type>/<id> --purpose <purpose> --discipline <discipline>`; write the native " +
	"files it names, then run `adeck check --artifact <type>/<id>`. Give the person the Open link it prints. " +
	"The link it prints works only on this computer; on another device the person opens the artifact in Pi Roam's " +
	"Artideck panel beside the session (the Artideck item in the session header). Comments, picks and answers arrive " +
	"here as messages from Artideck. Commands that mention adeck automatically carry this session's Artideck identity. " +
	"If `adeck` is not installed, tell the person to install it for Pi Roam: " +
	"`npx artideck install --mode artifacts --harness agents --yes`, then install the Pi Roam integration in Pi " +
	"Settings under Artideck.";

export default defineFacet((host) => {
	contribute(host, roamArtideckPlugin.id("agent"), (self) => {
		const session = self.registry(WorkerRuntime).value.session;
		self.contribute(HarnessPlugins, [
			defineExtension({
				name: roamArtideckPlugin.id("agent"),
				sections: [section("roam-artideck", () => ARTIDECK_TEXT)],
				hooks: [
					hook(ToolTask, {
						beforeTool: (call, api) => {
							if (call.name !== "bash" && call.name !== "powershell") return undefined;
							const command = call.arguments.command;
							if (typeof command !== "string") return undefined;
							const turn = `${api.conversationId}:${call.id}`;
							const rewritten = withArtideckEnv(command, session, turn);
							if (rewritten === command) return undefined;
							return { arguments: { ...call.arguments, command: rewritten } };
						},
					}),
				],
			}),
		]);
	});
});
