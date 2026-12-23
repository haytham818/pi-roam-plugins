// The Artideck integration folder roam-artideck installs with `adeck integration add`: the manifest Artideck reads,
// and the small dependency-free command that posts each Artideck event to this Pi's integration route.

/** The integration's name in Artideck (the folder it is copied to under Artideck's server home). */
export const INTEGRATION_NAME = "pi-roam";

/** The integration's version, written to its manifest and shown by `adeck integration list`. */
export const INTEGRATION_VERSION = "0.1.0";

/** The manifest of the Pi Roam integration, as `integration.json`. */
export function integrationManifest(): string {
	return `${JSON.stringify(
		{
			manifest: 1,
			name: INTEGRATION_NAME,
			label: "Pi Roam",
			version: INTEGRATION_VERSION,
			command: ["node", "main.mjs"],
			conversation: {
				id: "ARTIDECK_CHAT_ID",
				turn: "ARTIDECK_TURN_ID",
				envPrefix: "ARTIDECK_",
			},
		},
		null,
		"\t",
	)}\n`;
}

/**
 * The integration command (`main.mjs`): Artideck runs it with the event's name as the last argument and one JSON
 * object on stdin, the other events from its local server and `checked` inside the agent's own turn. It reads this
 * Pi's connection file (written by the server facet) and posts the event to Pi Roam; a missing connection or a busy
 * Pi Roam exits 75 so Artideck tries again later, any other failure exits 1 with the reason on stderr.
 */
export function integrationMain(connectionFile: string): string {
	return `import { readFile } from "node:fs/promises";

const CONNECTION_FILE = ${JSON.stringify(connectionFile)};
const BUSY = 75;

async function main() {
	const event = process.argv.at(-1) ?? "";
	let input = "";
	for await (const chunk of process.stdin) input += chunk;
	let data;
	try {
		data = JSON.parse(input);
	} catch {
		console.error("Pi Roam integration: invalid JSON on stdin");
		process.exitCode = 1;
		return;
	}
	if (typeof data?.conversation !== "string" || data.conversation.length === 0) {
		// An event with no conversation is not this integration's (the manifest's variable was not set).
		process.exitCode = 0;
		return;
	}
	let connection;
	try {
		connection = JSON.parse(await readFile(CONNECTION_FILE, "utf8"));
		if (typeof connection?.url !== "string" || typeof connection?.token !== "string") {
			throw new Error("connection file has no url or token");
		}
	} catch (error) {
		console.error(\`Pi Roam connection is not available yet: \${error instanceof Error ? error.message : String(error)}\`);
		process.exitCode = BUSY;
		return;
	}
	let response;
	try {
		response = await fetch(\`\${connection.url.replace(/\\/$/, "")}/x/roam.artideck/integration\`, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ token: connection.token, event, payload: data }),
			signal: AbortSignal.timeout(60_000),
		});
	} catch (error) {
		console.error(\`Pi Roam is not reachable: \${error instanceof Error ? error.message : String(error)}\`);
		process.exitCode = BUSY;
		return;
	}
	let body = {};
	try {
		body = await response.json();
	} catch {}
	if (response.status === 409) {
		console.error(typeof body?.error === "string" ? body.error : "Pi Roam is busy");
		process.exitCode = BUSY;
		return;
	}
	if (!response.ok) {
		console.error(typeof body?.error === "string" ? body.error : \`Pi Roam answered HTTP \${response.status}\`);
		process.exitCode = 1;
		return;
	}
	if (body && body.state !== undefined && body.state !== null) {
		process.stdout.write(\`\${JSON.stringify(body.state)}\\n\`);
	}
	process.exitCode = 0;
}

await main();
`;
}
