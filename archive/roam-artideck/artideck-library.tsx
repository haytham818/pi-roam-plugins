// The Artideck library app: Artideck's own library (search, type filters, every registered project) served through
// Pi Roam's origin at /index.html, filling the app area. The coding rail's entry opens it.

import type { AppProps } from "@earendil-works/pi-roam/v1/web";
import { ErrorLine, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useArtideckAuth } from "./artideck-auth.ts";
import { messages } from "./messages.ts";
import styles from "./roam-artideck.module.css";

/** The library content for one auth state: loading, the sign-in refusal, or the embedded library page. */
export function ArtideckLibraryScreen({ auth }: { readonly auth: "loading" | "ready" | "failed" }) {
	const { t } = useMessages(messages);
	if (auth === "failed") {
		return (
			<div className={styles.library} data-roam-artideck-library-state="failed">
				<div className={styles.empty}>
					<ErrorLine text={t("authFailed")} />
				</div>
			</div>
		);
	}
	if (auth === "loading") {
		return (
			<div className={styles.library} data-roam-artideck-library-state="loading">
				<div className={styles.empty}>
					<p className={styles.muted}>{t("loading")}</p>
				</div>
			</div>
		);
	}
	return (
		<div className={styles.library} data-roam-artideck-library="">
			<iframe
				allow="clipboard-read; clipboard-write"
				className={styles.libraryFrame}
				data-roam-artideck-library-frame=""
				src="/index.html"
				title={t("libraryTitle")}
			/>
		</div>
	);
}

/** The library app's page. */
export function ArtideckLibraryAppView(_props: AppProps) {
	const auth = useArtideckAuth();
	return <ArtideckLibraryScreen auth={auth} />;
}
