// The roam-ask server facet: the questionnaire request type the agents' `ask` tool raises. The gate on the tool
// parks its call and Things wakes it with the answers when the request settles: nothing else lives on the server.

import { defineFacet } from "@earendil-works/pi-roam/v1";
import { serveRequestTypes } from "@earendil-works/pi-roam/v1/server";
import { AskRequest } from "./contract.ts";

export default defineFacet((_host, self) => {
	serveRequestTypes(self, [AskRequest]);
});
