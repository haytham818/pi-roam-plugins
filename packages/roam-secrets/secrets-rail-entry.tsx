// A header action in the coding rail, directly under AI Quota/Search, opening the saved-secrets app.

import { Button } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { KeyIcon, useLinks, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useRoute } from "@earendil-works/pi-roam/v1/web/kit";
import { SecretsApp } from "./contract.ts";
import { messages } from "./messages.ts";

/** The rail's entry to saved secrets; `root` is the place the rail is drawn from. */
export function SecretsRailEntry({ root }: { readonly root: WorkspaceId }) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const route = useRoute();
	// Keep the place the reader is at (a session, a project or a thing) so Back returns right back to it.
	const target =
		route.kind === "target" || route.kind === "at" ? route.target : ({ kind: "workspace", workspace: root } as const);
	return (
		<Button
			data-secrets-rail-entry=""
			hierarchy="tertiary"
			iconStart={<KeyIcon />}
			onClick={() => links.open(target, { kind: "app", app: SecretsApp })}
			type="button"
		>
			{t("appTitle")}
		</Button>
	);
}
