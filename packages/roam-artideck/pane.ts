// The roam-artideck page contract: the side entry that opens Artideck's artifact panel inside Pi Roam, and the
// artifact its piece names.

import { plugin, type RouteShape } from "@earendil-works/pi-roam/v1/web";

const artideckWeb = plugin("roam.artideck");

/** What the Artideck pane shows: an artifact's slug (`type/slug`), or none to pick the session's latest. */
export type ArtideckPaneSpot = { readonly artifact?: string };

const ARTIFACT_TYPE = /^(?:artboard|document|whiteboard|html|slides|report|storyboard|table|verify)$/;
const ARTIFACT_SLUG = /^[a-z0-9][a-z0-9-]{0,63}$/;

/** The pane's piece of the address: `<type>/<slug>`; empty is the pane's own choice. */
export const artideckPaneRoute: RouteShape<ArtideckPaneSpot | undefined> = {
	parse: (segments) => {
		const [type, slug, ...rest] = segments;
		if (type === undefined) return { value: undefined, inner: [] };
		if (rest.length > 0 || !ARTIFACT_TYPE.test(type) || slug === undefined || !ARTIFACT_SLUG.test(slug)) {
			return undefined;
		}
		return { value: { artifact: `${type}/${slug}` }, inner: [] };
	},
	format: (value) => {
		if (value?.artifact === undefined) return [];
		const [type, slug] = value.artifact.split("/");
		return type !== undefined && slug !== undefined ? [type, slug] : [];
	},
};

/** The Artideck panel, a side entry of `SessionParts`: the embedded Artideck viewer for a session's artifacts. */
export const ArtideckPane = artideckWeb.sidePart<ArtideckPaneSpot | undefined>("pane");
