// The roam-ask server facet: the questionnaire request type the agents' `ask` tool raises and the ask tools kind's
// switches, the value per thing seeded in Pi and flipped one switch at a time.

import { defineFacet } from "@earendil-works/pi-roam/v1";
import { switchesValue } from "@earendil-works/pi-roam/v1/harness";
import { serveRequestTypes } from "@earendil-works/pi-roam/v1/server";
import { serveToolSwitches } from "@earendil-works/pi-roam/v1/server/harness";
import { ASK_SWITCHES, AskRequest, AskToolsKind } from "./contract.ts";
import { roamAskPlugin } from "./plugin.ts";

/** The ask tools' switches, a value per thing (`switchesValue`). */
const AskSwitches = roamAskPlugin.thingValue(AskToolsKind, "switches", switchesValue(ASK_SWITCHES));

export default defineFacet((host, self) => {
	serveRequestTypes(self, [AskRequest]);
	serveToolSwitches(host, AskToolsKind, ASK_SWITCHES, AskSwitches);
});
