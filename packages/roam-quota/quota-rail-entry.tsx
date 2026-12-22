// A header action in the coding rail, right under Search, opening the quota app.

import { Button } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { MonitoringIcon, useLinks, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useRoute } from "@earendil-works/pi-roam/v1/web/kit";
import { QuotaApp } from "./contract.ts";
import { messages } from "./messages.ts";

/** The rail's entry to the quota app; `root` is the place the rail is drawn from. */
export function QuotaRailEntry({ root }: { readonly root: WorkspaceId }) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const route = useRoute();
	// Keep the place the reader is at (a session, a project or a thing) so Back returns right back to it.
	const target =
		route.kind === "target" || route.kind === "at" ? route.target : ({ kind: "workspace", workspace: root } as const);
	return (
		<Button
			data-quota-rail-entry=""
			hierarchy="tertiary"
			iconStart={<MonitoringIcon />}
			onClick={() => links.open(target, { kind: "app", app: QuotaApp })}
			type="button"
		>
			{t("appTitle")}
		</Button>
	);
}
