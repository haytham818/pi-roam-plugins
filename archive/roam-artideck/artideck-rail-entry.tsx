// The coding rail's entry to the Artideck library, directly below AI 余额.

import { Button } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { DescriptionIcon, useLinks, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useRoute } from "@earendil-works/pi-roam/v1/web/kit";
import { ArtideckLibraryApp } from "./contract.ts";
import { messages } from "./messages.ts";

/** The rail's entry opening the Artideck library app; `root` is the place the rail is drawn from. */
export function ArtideckRailEntry({ root }: { readonly root: WorkspaceId }) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const route = useRoute();
	// Keep the place the reader is at (a session, a project or a thing) so Back returns right back to it.
	const target =
		route.kind === "target" || route.kind === "at" ? route.target : ({ kind: "workspace", workspace: root } as const);
	return (
		<Button
			data-roam-artideck-rail-entry=""
			hierarchy="tertiary"
			iconStart={<DescriptionIcon />}
			onClick={() => links.open(target, { kind: "app", app: ArtideckLibraryApp })}
			type="button"
		>
			{t("libraryTitle")}
		</Button>
	);
}
