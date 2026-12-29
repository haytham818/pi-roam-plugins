import { admin, obj } from "@earendil-works/pi-roam/v1";
import { leftoverPlugin } from "./plugin.ts";

const messages = leftoverPlugin.messages({
	en: { tickView: "View the leftover entry" },
});

export const LeftoverKind = leftoverPlugin.thing("settings", {
	version: 1,
	seed: { name: "Leftover entry", input: {} },
	input: obj({}),
	ticks: {
		view: { label: messages.message("tickView"), for: "people", atLeast: admin, gives: [] },
	},
});
