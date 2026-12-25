// The page's sign-in handshake for the Artideck proxy: receives the person's Pi sign-in token from localStorage and
// posts it to the plugin's auth route, which sets the HttpOnly cookie native iframe requests carry.

import { SIGN_IN_STORAGE } from "@earendil-works/pi-roam/v1";
import { useEffect, useState } from "react";
import { roamArtideckPlugin } from "./plugin.ts";

/** The route the page calls with its bearer sign-in to set the cookie native iframe requests carry. */
const AUTH_PATH = roamArtideckPlugin.route("auth");

/** Whether the panel can authenticate: loading, ready once the cookie is set, or failed. */
export function useArtideckAuth(enabled = true): "loading" | "ready" | "failed" {
	const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
	useEffect(() => {
		if (!enabled) return;
		let cancelled = false;
		let token: string | null = null;
		try {
			token = localStorage.getItem(SIGN_IN_STORAGE);
		} catch {
			token = null;
		}
		if (token === null) {
			setState("failed");
			return;
		}
		void fetch(AUTH_PATH, {
			method: "POST",
			headers: { authorization: `Bearer ${token}` },
			credentials: "same-origin",
		})
			.then((response) => {
				if (!cancelled) setState(response.ok ? "ready" : "failed");
			})
			.catch(() => {
				if (!cancelled) setState("failed");
			});
		return () => {
			cancelled = true;
		};
	}, [enabled]);
	return state;
}
